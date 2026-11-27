// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Ghost Protocol
/// @notice Multi-party document integrity and approval registry.
/// @dev Only a document's SHA-256 fingerprint and an off-chain pointer (e.g. an
///      IPFS CID of the encrypted file) are stored on-chain; the content itself
///      never touches the chain. A document needs M-of-N approvals from a fixed
///      approver set. Every revision is a new version that resets approvals, and
///      all versions stay verifiable forever. Events form the audit trail.
contract GhostProtocol {
    // ------------------------------------------------------------------
    // Types
    // ------------------------------------------------------------------

    enum Status {
        Pending, // waiting for approvals
        Approved, // threshold reached
        Rejected, // an approver rejected the current version
        Expired, // deadline passed before threshold was reached
        Revoked // withdrawn by the owner (terminal)
    }

    enum Decision {
        None,
        Approved,
        Rejected
    }

    struct Version {
        bytes32 hash; // SHA-256 of the original file
        string cid; // off-chain location of the (encrypted) file
        uint64 timestamp; // block time the version was anchored
    }

    struct Document {
        address owner;
        string title;
        uint8 threshold; // approvals required (M)
        uint8 approvalCount; // approvals on the current version
        Status status;
        uint64 createdAt;
        uint64 deadline; // 0 = no deadline
        uint32 currentVersion; // 1-based
    }

    /// @notice Flattened view returned by {getDocument}.
    struct DocumentView {
        uint256 id;
        address owner;
        string title;
        uint8 threshold;
        uint8 approvalCount;
        Status status; // effective status (reports Expired once the deadline passed)
        uint64 createdAt;
        uint64 deadline;
        uint32 currentVersion;
        bytes32 currentHash;
        string currentCid;
        address[] approvers;
    }

    struct VerifyResult {
        bool exists;
        uint256 docId;
        uint32 version;
        bool isLatest; // true if this hash is the document's current version
        Status status; // effective status of the document
        uint64 anchoredAt;
    }

    // ------------------------------------------------------------------
    // Constants & storage
    // ------------------------------------------------------------------

    uint256 public constant MAX_APPROVERS = 20;

    /// @notice Number of registered documents. Document ids run 1..documentCount.
    uint256 public documentCount;

    mapping(uint256 => Document) private _docs;
    mapping(uint256 => Version[]) private _versions;
    mapping(uint256 => address[]) private _approvers;
    mapping(uint256 => mapping(address => bool)) private _isApprover;
    // docId => version => approver => decision
    mapping(uint256 => mapping(uint32 => mapping(address => Decision))) private _decisions;

    // hash => docId / version (docId 0 means "unknown hash")
    mapping(bytes32 => uint256) private _hashToDoc;
    mapping(bytes32 => uint32) private _hashToVersion;

    mapping(address => uint256[]) private _ownerDocs;
    mapping(address => uint256[]) private _approverDocs;

    // ------------------------------------------------------------------
    // Events (the on-chain audit trail)
    // ------------------------------------------------------------------

    event DocumentRegistered(
        uint256 indexed docId,
        address indexed owner,
        bytes32 indexed hash,
        string cid,
        string title,
        uint8 threshold,
        address[] approvers,
        uint64 deadline
    );
    event DocumentApproved(uint256 indexed docId, uint32 indexed version, address indexed approver, uint8 approvalCount);
    event DocumentRejected(uint256 indexed docId, uint32 indexed version, address indexed approver, string reason);
    event DocumentFinalized(uint256 indexed docId, uint32 indexed version, bytes32 hash);
    event DocumentRevised(uint256 indexed docId, uint32 indexed version, bytes32 indexed hash, string cid, uint64 deadline);
    event DocumentExpired(uint256 indexed docId, uint32 indexed version);
    event DocumentRevoked(uint256 indexed docId, uint32 indexed version);

    // ------------------------------------------------------------------
    // Errors
    // ------------------------------------------------------------------

    error InvalidHash();
    error HashAlreadyRegistered(bytes32 hash, uint256 docId);
    error InvalidApprovers();
    error DuplicateApprover(address approver);
    error OwnerCannotBeApprover();
    error InvalidThreshold();
    error InvalidDeadline();
    error DocumentNotFound(uint256 docId);
    error NotOwner();
    error NotApprover();
    error AlreadyDecided();
    error NotPending(Status status);
    error DeadlinePassed();
    error DeadlineNotPassed();
    error EmptyReason();

    // ------------------------------------------------------------------
    // Modifiers
    // ------------------------------------------------------------------

    modifier exists(uint256 docId) {
        if (docId == 0 || docId > documentCount) revert DocumentNotFound(docId);
        _;
    }

    modifier onlyOwner(uint256 docId) {
        if (_docs[docId].owner != msg.sender) revert NotOwner();
        _;
    }

    // ------------------------------------------------------------------
    // Write functions
    // ------------------------------------------------------------------

    /// @notice Anchor a new document and request approvals.
    /// @param hash      SHA-256 of the file.
    /// @param cid       Off-chain pointer (IPFS CID) of the encrypted file.
    /// @param title     Human-readable title.
    /// @param approvers Distinct approver addresses (1..MAX_APPROVERS, owner excluded).
    /// @param threshold Approvals required, 1..approvers.length.
    /// @param deadline  Unix time after which approvals close; 0 = no deadline.
    function registerDocument(
        bytes32 hash,
        string calldata cid,
        string calldata title,
        address[] calldata approvers,
        uint8 threshold,
        uint64 deadline
    ) external returns (uint256 docId) {
        _checkNewHash(hash);
        uint256 n = approvers.length;
        if (n == 0 || n > MAX_APPROVERS) revert InvalidApprovers();
        if (threshold == 0 || threshold > n) revert InvalidThreshold();
        _checkDeadline(deadline);

        docId = ++documentCount;

        for (uint256 i = 0; i < n; ++i) {
            address a = approvers[i];
            if (a == address(0)) revert InvalidApprovers();
            if (a == msg.sender) revert OwnerCannotBeApprover();
            if (_isApprover[docId][a]) revert DuplicateApprover(a);
            _isApprover[docId][a] = true;
            _approverDocs[a].push(docId);
        }
        _approvers[docId] = approvers;

        _docs[docId] = Document({
            owner: msg.sender,
            title: title,
            threshold: threshold,
            approvalCount: 0,
            status: Status.Pending,
            createdAt: uint64(block.timestamp),
            deadline: deadline,
            currentVersion: 1
        });
        _addVersion(docId, 1, hash, cid);
        _ownerDocs[msg.sender].push(docId);

        emit DocumentRegistered(docId, msg.sender, hash, cid, title, threshold, approvers, deadline);
    }

    /// @notice Approve the current version of a document.
    function approve(uint256 docId) external exists(docId) {
        Document storage d = _beforeDecision(docId);
        uint32 v = d.currentVersion;

        _decisions[docId][v][msg.sender] = Decision.Approved;
        uint8 count = ++d.approvalCount;
        emit DocumentApproved(docId, v, msg.sender, count);

        if (count >= d.threshold) {
            d.status = Status.Approved;
            emit DocumentFinalized(docId, v, _versions[docId][v - 1].hash);
        }
    }

    /// @notice Reject the current version of a document. One rejection is final
    ///         for this version; the owner may revise to start a new round.
    function reject(uint256 docId, string calldata reason) external exists(docId) {
        if (bytes(reason).length == 0) revert EmptyReason();
        Document storage d = _beforeDecision(docId);
        uint32 v = d.currentVersion;

        _decisions[docId][v][msg.sender] = Decision.Rejected;
        d.status = Status.Rejected;
        emit DocumentRejected(docId, v, msg.sender, reason);
    }

    /// @notice Upload a new version. Resets approvals and reopens the document.
    /// @param deadline New deadline for this round; 0 = no deadline.
    function revise(uint256 docId, bytes32 newHash, string calldata newCid, uint64 deadline)
        external
        exists(docId)
        onlyOwner(docId)
    {
        Document storage d = _docs[docId];
        if (d.status == Status.Revoked) revert NotPending(Status.Revoked);
        _checkNewHash(newHash);
        _checkDeadline(deadline);

        uint32 v = d.currentVersion + 1;
        d.currentVersion = v;
        d.approvalCount = 0;
        d.status = Status.Pending;
        d.deadline = deadline;
        _addVersion(docId, v, newHash, newCid);

        emit DocumentRevised(docId, v, newHash, newCid, deadline);
    }

    /// @notice Permanently withdraw a document. Its hashes remain verifiable
    ///         but will report status Revoked.
    function revoke(uint256 docId) external exists(docId) onlyOwner(docId) {
        Document storage d = _docs[docId];
        if (d.status == Status.Revoked) revert NotPending(Status.Revoked);
        d.status = Status.Revoked;
        emit DocumentRevoked(docId, d.currentVersion);
    }

    /// @notice Persist the Expired status once a pending document's deadline
    ///         has passed. Anyone may call this.
    function markExpired(uint256 docId) external exists(docId) {
        Document storage d = _docs[docId];
        if (d.status != Status.Pending) revert NotPending(d.status);
        if (!_isPastDeadline(d)) revert DeadlineNotPassed();
        d.status = Status.Expired;
        emit DocumentExpired(docId, d.currentVersion);
    }

    // ------------------------------------------------------------------
    // Read functions
    // ------------------------------------------------------------------

    /// @notice Look up a file hash. This is what the public Verify page calls.
    function verify(bytes32 hash) external view returns (VerifyResult memory r) {
        uint256 docId = _hashToDoc[hash];
        if (docId == 0) return r; // exists = false
        uint32 v = _hashToVersion[hash];
        Document storage d = _docs[docId];
        r = VerifyResult({
            exists: true,
            docId: docId,
            version: v,
            isLatest: v == d.currentVersion,
            status: _effectiveStatus(d),
            anchoredAt: _versions[docId][v - 1].timestamp
        });
    }

    function getDocument(uint256 docId) external view exists(docId) returns (DocumentView memory) {
        Document storage d = _docs[docId];
        Version storage cur = _versions[docId][d.currentVersion - 1];
        return DocumentView({
            id: docId,
            owner: d.owner,
            title: d.title,
            threshold: d.threshold,
            approvalCount: d.approvalCount,
            status: _effectiveStatus(d),
            createdAt: d.createdAt,
            deadline: d.deadline,
            currentVersion: d.currentVersion,
            currentHash: cur.hash,
            currentCid: cur.cid,
            approvers: _approvers[docId]
        });
    }

    function getVersions(uint256 docId) external view exists(docId) returns (Version[] memory) {
        return _versions[docId];
    }

    function getApprovers(uint256 docId) external view exists(docId) returns (address[] memory) {
        return _approvers[docId];
    }

    function isApprover(uint256 docId, address account) external view returns (bool) {
        return _isApprover[docId][account];
    }

    function getDecision(uint256 docId, uint32 version, address approver) external view returns (Decision) {
        return _decisions[docId][version][approver];
    }

    /// @notice Decisions of every approver on a given version, in approver order.
    function getDecisions(uint256 docId, uint32 version)
        external
        view
        exists(docId)
        returns (address[] memory approvers, Decision[] memory decisions)
    {
        approvers = _approvers[docId];
        decisions = new Decision[](approvers.length);
        for (uint256 i = 0; i < approvers.length; ++i) {
            decisions[i] = _decisions[docId][version][approvers[i]];
        }
    }

    function getDocumentsByOwner(address owner) external view returns (uint256[] memory) {
        return _ownerDocs[owner];
    }

    function getDocumentsByApprover(address approver) external view returns (uint256[] memory) {
        return _approverDocs[approver];
    }

    // ------------------------------------------------------------------
    // Internal helpers
    // ------------------------------------------------------------------

    function _beforeDecision(uint256 docId) private view returns (Document storage d) {
        d = _docs[docId];
        if (!_isApprover[docId][msg.sender]) revert NotApprover();
        if (d.status != Status.Pending) revert NotPending(d.status);
        if (_isPastDeadline(d)) revert DeadlinePassed();
        if (_decisions[docId][d.currentVersion][msg.sender] != Decision.None) revert AlreadyDecided();
    }

    function _addVersion(uint256 docId, uint32 v, bytes32 hash, string calldata cid) private {
        _versions[docId].push(Version({hash: hash, cid: cid, timestamp: uint64(block.timestamp)}));
        _hashToDoc[hash] = docId;
        _hashToVersion[hash] = v;
    }

    function _checkNewHash(bytes32 hash) private view {
        if (hash == bytes32(0)) revert InvalidHash();
        uint256 existing = _hashToDoc[hash];
        if (existing != 0) revert HashAlreadyRegistered(hash, existing);
    }

    function _checkDeadline(uint64 deadline) private view {
        if (deadline != 0 && deadline <= block.timestamp) revert InvalidDeadline();
    }

    function _isPastDeadline(Document storage d) private view returns (bool) {
        return d.deadline != 0 && block.timestamp > d.deadline;
    }

    function _effectiveStatus(Document storage d) private view returns (Status) {
        if (d.status == Status.Pending && _isPastDeadline(d)) return Status.Expired;
        return d.status;
    }
}
