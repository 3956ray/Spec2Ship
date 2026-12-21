// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// Test-only six-decimal ERC20 implementing the EIP-3009 transfer used by x402 exact.
/// No owner, subsequent issuance, deposits, redemption, or report/identity storage.
contract PassportTestToken is ERC20, EIP712 {
    bytes32 public constant TRANSFER_WITH_AUTHORIZATION_TYPEHASH = keccak256(
        "TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );
    mapping(address => mapping(bytes32 => bool)) public authorizationState;
    event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce);

    constructor(address buyer) ERC20("Risk Passport Test", "RPTEST") EIP712("Risk Passport Test", "1") {
        require(block.chainid == 400, "ME testnet only");
        _mint(buyer, 1_000_000);
    }

    function decimals() public pure override returns (uint8) { return 6; }

    function DOMAIN_SEPARATOR() external view returns (bytes32) { return _domainSeparatorV4(); }

    function transferWithAuthorization(
        address from, address to, uint256 value, uint256 validAfter, uint256 validBefore,
        bytes32 nonce, uint8 v, bytes32 r, bytes32 s
    ) external {
        require(block.timestamp > validAfter && block.timestamp < validBefore, "Invalid window");
        require(!authorizationState[from][nonce], "Already used");
        bytes32 body = keccak256(abi.encode(
            TRANSFER_WITH_AUTHORIZATION_TYPEHASH, from, to, value, validAfter, validBefore, nonce
        ));
        require(ECDSA.recover(_hashTypedDataV4(body), v, r, s) == from, "Wrong payer");
        authorizationState[from][nonce] = true;
        emit AuthorizationUsed(from, nonce);
        _transfer(from, to, value);
    }
}
