// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {PassportRegistry} from "../../contracts/PassportRegistry.sol";

/// @dev Constructor return data is inspected with a read-only contract creation eth_call.
contract RegistryProbe {
    constructor(bytes32 subject, bytes32 reportDigest) {
        PassportRegistry registry = new PassportRegistry();
        registry.publish(subject, 0, reportDigest);
        (uint256 version, bytes32 digest) = registry.latest(subject);
        bytes memory result = abi.encode(block.chainid, version, digest);
        assembly ("memory-safe") { return(add(result, 32), mload(result)) }
    }
}
