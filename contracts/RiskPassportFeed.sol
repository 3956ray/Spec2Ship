// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice ME testnet, Rillo only. Issuer-attested P17 results, never loan approvals.
contract RiskPassportFeed {
    bytes32 public constant REPORT = keccak256("Spec2Ship/ME-400/Rillo/public-report/v1");
    address public immutable issuer;
    uint64 public immutable reportEnd;

    struct Consent { uint64 epoch; uint64 until; }
    struct Record {
        uint64 version;
        uint64 epoch;
        uint64 height;
        uint64 checkedAt;
        uint64 updatedAt;
        uint64 expires;
        uint16 tenths;
        uint8 coverage;
        bytes32 digest;
        bool rated;
        bool historical;
    }
    mapping(bytes32 => Consent) public consent;
    mapping(bytes32 => Record) public records;
    mapping(bytes32 => bool) public consumed;
    event Grant(bytes32 indexed key, uint64 epoch, uint64 until);
    event Published(bytes32 indexed key, uint64 indexed version, bytes32 digest, uint64 height, bool rated);

    constructor(address publisher) {
        require(block.chainid == 400 && publisher != address(0));
        issuer = publisher;
        reportEnd = uint64(block.timestamp + 28 days);
        consent[REPORT] = Consent(1, reportEnd);
        emit Grant(REPORT, 1, reportEnd);
    }

    // No report-series key can be interpreted as a wallet key.
    function keyOf(address subject) public pure returns (bytes32) {
        require(subject != address(0));
        return bytes32(uint256(uint160(subject)));
    }

    /// @notice Opt into ongoing public Rillo scores for your own ME account.
    function enroll(uint64 until) external {
        require(msg.sender == tx.origin && until > block.timestamp && until <= block.timestamp + 28 days);
        _grant(keyOf(msg.sender), until);
    }

    function withdraw() external { _grant(keyOf(msg.sender), 0); }
    function revoke(bytes32 key) external {
        require(msg.sender == issuer && consent[key].until != 0);
        _grant(key, 0);
    }

    function _grant(bytes32 key, uint64 until) private {
        Consent storage g = consent[key];
        g.epoch++;
        g.until = until;
        emit Grant(key, g.epoch, until);
    }

    /// @dev checkedAt is the Hub cutoff time. Only the first isolated report can
    /// contain historical data. Its digest cannot be used for a personal loan.
    function publish(bytes32 key, Record calldata next) external {
        Consent memory g = consent[key];
        Record storage prev = records[key];
        require(msg.sender == issuer && g.epoch == next.epoch && block.timestamp < g.until);
        require(next.version == prev.version + 1 && next.height > prev.height);
        require(next.digest != 0 && !consumed[next.digest] && next.updatedAt == 0);
        require(next.expires > block.timestamp && next.expires <= g.until);
        require(next.checkedAt > prev.checkedAt && next.checkedAt <= block.timestamp);
        if (next.historical) {
            require(key == REPORT && next.version == 1 && next.expires <= block.timestamp + 20 minutes);
        } else {
            require(block.timestamp < next.checkedAt + 10 minutes && next.expires <= next.checkedAt + 90 minutes);
        }
        if (next.rated) require(next.tenths <= 1000 && next.coverage >= 70 && next.coverage <= 100);
        else require(next.tenths == 0 && next.coverage == 0);
        consumed[next.digest] = true;
        records[key] = next;
        records[key].updatedAt = uint64(block.timestamp);
        emit Published(key, next.version, next.digest, next.height, next.rated);
    }

    // 0 missing, 1 active, 2 expired, 3 revoked, 4 stale or unrated, 5 historical.
    function state(bytes32 key) public view returns (uint8) {
        Consent memory g = consent[key];
        Record storage r = records[key];
        if (g.epoch != 0 && (g.until == 0 || (r.version != 0 && r.epoch != g.epoch))) return 3;
        if (r.version == 0) return 0;
        if (block.timestamp >= r.expires || block.timestamp >= g.until) return 2;
        if (!r.rated) return 4;
        if (r.historical) return 5;
        if (block.timestamp >= r.checkedAt + 1 hours) return 4;
        return 1;
    }

    function grade(uint16 n) public pure returns (bytes1) {
        if (n >= 950) return "A";
        if (n >= 800) return "B";
        if (n >= 700) return "C";
        if (n >= 600) return "D";
        return "F";
    }

    function lookup(bytes32 key) external view returns (Record memory) { return records[key]; }
    function isValid(address who) public view returns (bool) { return state(keyOf(who)) == 1; }
    function verify(address who, bytes32 digest) external view returns (bool) {
        return isValid(who) && records[keyOf(who)].digest == digest;
    }
    function getScore(address who) public view returns (uint16) {
        require(isValid(who));
        return records[keyOf(who)].tenths;
    }
    function getGrade(address who) external view returns (bytes1) { return grade(getScore(who)); }
    function getLastUpdated(address who) external view returns (uint64) { return records[keyOf(who)].updatedAt; }
}
