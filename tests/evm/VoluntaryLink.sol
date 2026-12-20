// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @dev Local consent and freshness experiment. No NFT interface or production identity binding.
contract VoluntaryLink {
    address public immutable issuer = msg.sender;
    struct Head {
        bytes32 commitment;
        uint64 revision;
        uint64 expiresAt;
        bool revoked;
    }
    mapping(address => Head) public heads;
    mapping(address => bytes32) private offers;
    event Changed(address indexed holder, uint64 revision, bytes32 commitment, bool revoked);

    constructor() { require(block.chainid == 31337); }

    function propose(address holder, uint64 expected, bytes32 commitment, uint64 expiresAt) external {
        Head storage current = heads[holder];
        require(msg.sender == issuer && holder != address(0) && !current.revoked);
        require(expected == current.revision && commitment != bytes32(0));
        require(expiresAt > block.timestamp && commitment != current.commitment);
        offers[holder] = keccak256(abi.encode(expected, commitment, expiresAt));
    }

    function accept(uint64 expected, bytes32 commitment, uint64 expiresAt) external {
        Head storage current = heads[msg.sender];
        require(!current.revoked && expected == current.revision && expiresAt > block.timestamp);
        require(offers[msg.sender] == keccak256(abi.encode(expected, commitment, expiresAt)));
        delete offers[msg.sender];
        heads[msg.sender] = Head(commitment, expected + 1, expiresAt, false);
        emit Changed(msg.sender, expected + 1, commitment, false);
    }

    function revoke(address holder, uint64 expected) external {
        Head storage current = heads[holder];
        require(msg.sender == issuer && expected > 0 && expected == current.revision && !current.revoked);
        current.revoked = true;
        current.revision++;
        delete offers[holder];
        emit Changed(holder, current.revision, current.commitment, true);
    }

    function matches(address holder, uint64 revision, bytes32 commitment) external view returns (bool) {
        Head storage current = heads[holder];
        return revision > 0 && !current.revoked && current.expiresAt > block.timestamp &&
            current.revision == revision && current.commitment == commitment;
    }
}
