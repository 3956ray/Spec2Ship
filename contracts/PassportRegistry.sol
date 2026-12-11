// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice Issuer-scoped, append-only commitments to exact off-chain report files.
contract PassportRegistry {
    struct Entry {
        uint256 version;
        bytes32 digest;
    }

    address public immutable issuer;
    mapping(bytes32 subject => Entry) public latest;

    error Unauthorized();
    error EmptyCommitment();
    error StaleVersion();
    error UnchangedReport();

    event Published(bytes32 indexed subject, uint256 indexed version, bytes32 digest);

    constructor() {
        issuer = msg.sender;
    }

    function publish(bytes32 subject, uint256 expectedVersion, bytes32 digest) external {
        if (msg.sender != issuer) revert Unauthorized();
        if (subject == bytes32(0) || digest == bytes32(0)) revert EmptyCommitment();
        Entry storage current = latest[subject];
        if (current.version != expectedVersion) revert StaleVersion();
        if (current.digest == digest) revert UnchangedReport();
        current.version = expectedVersion + 1;
        current.digest = digest;
        emit Published(subject, current.version, digest);
    }
}
