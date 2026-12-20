// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import "./PassportTestToken.sol";

// Only for RPC eth_call, never submitted. Simulate both operations in a
// single call so that the authorization can use a fresh contract address.
contract Probe {
    constructor(address buyer, address to, uint256 expiry, bytes32 nonce, uint8 v, bytes32 r, bytes32 s) {
        PassportTestToken token = new PassportTestToken(buyer);
        token.transferWithAuthorization(buyer, to, 10000, 0, expiry, nonce, v, r, s);
        bytes memory result = abi.encode(address(token), token.balanceOf(to), token.authorizationState(buyer, nonce));
        assembly { return(add(result, 32), mload(result)) }
    }
}
