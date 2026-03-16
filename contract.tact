asm fun blsPairingCheck(
    x1: Slice, y1: Slice,
    x2: Slice, y2: Slice,
    x3: Slice, y3: Slice,
    x4: Slice, y4: Slice,
    n: Int
): Int { BLS_PAIRING }

asm fun blsG1Negate(x: Slice): Slice { BLS_G1_NEG }
asm fun blsG1Mul(x: Slice, s: Int): Slice { BLS_G1_MUL }
asm fun blsG1Add(x: Slice, y: Slice): Slice { BLS_G1_ADD }

asm fun setCode(code: Cell) { SETCODE }

const MODE_EMERGENCY: Int = 1;
const MODE_NOT_INIT: Int = 2;

const OP_REFRESH_OTP: Int = 1;
const OP_CANCEL_OTP: Int = 2;
const OP_SEND_MSG: Int = 3;
const OP_ACTIVATE_EMERGENCY: Int = 4;
const OP_DISABLE_EMERGENCY: Int = 5;
const OP_CHANGE_PUBLIC_KEY: Int = 6;
const OP_SET_CODE: Int = 7;

const IC0: Slice = rawSlice("3fc6503b34131a4f72d35790cdeb6d877c693264bf857ce20f3d73c40b847a6d54c7ae176d3745799dbc52b251bf498c");
const IC1: Slice = rawSlice("712bc38fb17525bb17e38db2e296d267ff65633b6169e96a9c73b04962e8d9597ddc46371904c8dfec4dbe9c34267b2d");
const IC2: Slice = rawSlice("5b187ae81e02695a1d8b35f005920d730aa38f7edc7bee27fc310ca6eea75b6b8bf3240baab661c56b83d249654aeb97");
const IC3: Slice = rawSlice("14eb964897f7bbd46e8293edd3191eb16523a68e532137997a911e888f4e9f85c86e7774cb56de038d6b33d620341382");
const ALF1: Slice = rawSlice("9d44d014d11db5a98cc4a2dcd742758af341eb31a38210689624a7d0662ca6accd87c7c2d34e4d62fdb8c3c9dbcb4565");
const BETA2: Slice = rawSlice("1f7a480fef3c9250177bd3d0a3ca97de78d37ba43acb665cc6506fa818c591c1a20b78794c6c7718de8f82f6899c9d9bf1c9e277733e29b80c444a2dc4699d6995636b370e989715452816467f15cf9f19986472888574f44d09d234c4e0e048");
const GAMMA2: Slice = rawSlice("04148ed7e691e09bb4020058bdb73e710b50d03362b3eae6df898b802b015d6933aa172561a819d1e2e38d3cb6bc163173241cfe1920590985bd69394d403bec8bb0c719d818f5c26ae7b4cc0529163244d6bcf7edaca6cee9875afffc90d89d");
const DELTA2: Slice = rawSlice("48bf590ead62d7a79e7d45d09e3d4d27abfe4fc4dab8f0ba9d241616c5aaf81e2d8a93421b56cde1da1bbad7ccf9febb94c96a4811b07868481510e31974bd2d7b37167a1f600ac68fa76967d100797dcb41525e60e4ad5a56ab59b37cda42aa");

contract OtpWalletExtension(
    mode: Int as uint2,
    otpRoot: Int as uint256,
    seqno: Int as uint32,
    lastOtpTime: Int as uint64,
    failedAttempts: Int as uint4,
    expirationTime: Int as uint32,
    publicKey: Int as uint256,
    walletAddress: Address
) {

    fun validTime(t: Int): Bool {
        let nowMs = now() * 1000;
        if (t <= self.lastOtpTime) {
            return false;
        }
        return (t < nowMs + 60000) && (t > nowMs - 60000);
    }

    fun checkOtpProof(t: Int, root: Int, actionsHash: Int, otpProof: Slice): Bool {
        try {
            let aCell = otpProof.loadRef();
            let bCell = otpProof.loadRef();
            let cCell = otpProof.loadRef();

            let a = aCell.beginParse();
            let b = bCell.beginParse();
            let c = cCell.beginParse();

            var vkX = IC0;
            vkX = blsG1Add(vkX, blsG1Mul(IC1, t));
            vkX = blsG1Add(vkX, blsG1Mul(IC2, root));
            vkX = blsG1Add(vkX, blsG1Mul(IC3, actionsHash));

            let negA = blsG1Negate(a);

            let ok = blsPairingCheck(
                negA, b,
                ALF1, BETA2,
                vkX, GAMMA2,
                c, DELTA2,
                4
            );

            return ok != 0;
        } catch (e) {
            return false;
        }
    }

    receive() {}

    receive(msg: Slice) {
        if (self.mode == MODE_NOT_INIT) {
            let payload = msg.loadRef();
            let body = beginCell()
                .storeUint(0x10, 6)
                .storeAddress(self.walletAddress)
                .storeCoins(20000000)
                .storeUint(1, 1 + 4 + 4 + 64 + 32 + 1 + 1)
                .storeRef(payload)
                .endCell();
            sendRawMessage(body, 0);
            self.mode = 0;
            return;
        }

        let op = msg.loadUint(32);
        let queryId = msg.loadUint(64);

        let signature = msg.loadBits(512);
        let signedPayload = msg;
        let opSigned = msg.loadUint(32);
        throwUnless(38, opSigned == op);
        throwUnless(35, checkSignature(signedPayload.hash(), signature, self.publicKey));

        let t = msg.loadUint(64);
        throwUnless(33, self.validTime(t));

        let otpProof = msg.loadRef().beginParse();
        let remainingPayload = msg.loadRef();
        let givenActionsHash = msg.loadUint(256);
        let actionsHash = remainingPayload.beginParse().hash();
        throwUnless(42, givenActionsHash == actionsHash);

        let ok = self.checkOtpProof(t, self.otpRoot, actionsHash, otpProof);
        throwUnless(34, ok);

        self.failedAttempts = 0;
        self.lastOtpTime = t;

        if (op == OP_DISABLE_EMERGENCY) {
            self.mode = 0;
            return;
        }

        if (op == OP_CHANGE_PUBLIC_KEY) {
            let s = remainingPayload.beginParse();
            self.publicKey = s.loadUint(256);
            return;
        }

        if (op == OP_REFRESH_OTP) {
            let s = remainingPayload.beginParse();
            self.otpRoot = s.loadUint(256);
            return;
        }

        if (op == OP_CANCEL_OTP) {
            let body = beginCell()
                .storeUint(0x10, 6)
                .storeAddress(self.walletAddress)
                .storeCoins(20000000)
                .storeUint(1, 1 + 4 + 4 + 64 + 32 + 1 + 1)
                .storeRef(remainingPayload)
                .endCell();
            sendRawMessage(body, 0);
            return;
        }

        if (op == OP_SEND_MSG) {
            let s = remainingPayload.beginParse();
            let coins = s.loadCoins();
            let inner = s.loadRef();
            let body = beginCell()
                .storeUint(0x10, 6)
                .storeAddress(self.walletAddress)
                .storeCoins(coins)
                .storeUint(1, 1 + 4 + 4 + 64 + 32 + 1 + 1)
                .storeRef(inner)
                .endCell();
            sendRawMessage(body, 0);
            return;
        }

        if (op == OP_SET_CODE) {
            let newCode = remainingPayload;
            setCode(newCode);
            return;
        }

        throw(0xffff);
    }

    bounced(_: Slice) {}

    external(msg: Slice) {
        let signature = msg.loadBits(512);
        let cs = msg;

        let op = cs.loadUint(32);
        let validUntil = cs.loadUint(32);
        let msgSeqno = cs.loadUint(32);

        throwIf(32, validUntil <= now());

        throwUnless(35, checkSignature(msg.hash(), signature, self.publicKey));
        throwUnless(33, msgSeqno == self.seqno);

        if (self.mode == MODE_EMERGENCY) {
            throw(36);
        }

        if (op == OP_ACTIVATE_EMERGENCY || self.failedAttempts >= 3) {
            acceptMessage();
            self.mode = MODE_EMERGENCY;
            self.seqno += 1;
            return;
        }

        let t = cs.loadUint(64);
        throwUnless(41, self.validTime(t));

        let proofData = cs.loadRef().beginParse();
        let remainingPayload = cs.loadRef();
        let givenActionsHash = cs.loadUint(256);
        let actionsHash = remainingPayload.beginParse().hash();
        throwUnless(42, givenActionsHash == actionsHash);

        acceptMessage();

        let ok = self.checkOtpProof(t, self.otpRoot, actionsHash, proofData);

        if (!ok) {
            self.failedAttempts += 1;
            self.seqno += 1;
            return;
        }

        self.lastOtpTime = t;
        self.failedAttempts = 0;
        self.seqno += 1;

        if (op == OP_SEND_MSG) {
            let s = remainingPayload.beginParse();
            let coins = s.loadCoins();
            let inner = s.loadRef();
            let body = beginCell()
                .storeUint(0x10, 6)
                .storeAddress(self.walletAddress)
                .storeCoins(coins)
                .storeUint(1, 1 + 4 + 4 + 64 + 32 + 1 + 1)
                .storeRef(inner)
                .endCell();
            sendRawMessage(body, 0);
            return;
        }

        if (op == OP_REFRESH_OTP) {
            let s = remainingPayload.beginParse();
            self.otpRoot = s.loadUint(256);
            return;
        }

        if (op == OP_CANCEL_OTP) {
            let body = beginCell()
                .storeUint(0x10, 6)
                .storeAddress(self.walletAddress)
                .storeCoins(20000000)
                .storeUint(1, 1 + 4 + 4 + 64 + 32 + 1 + 1)
                .storeRef(remainingPayload)
                .endCell();
            sendRawMessage(body, 0);
            return;
        }
    }

    get fun seqno(): Int {
        return self.seqno;
    }

    get fun get_public_key(): Int {
        return self.publicKey;
    }

    get fun get_wallet_address(): Address {
        return self.walletAddress;
    }

    get fun get_mode(): Int {
        return self.mode;
    }

    get fun get_failed_attempts(): Int {
        return self.failedAttempts;
    }

    get fun get_expiration_time(): Int {
        return self.expirationTime;
    }

    get fun get_root(): Int {
        return self.otpRoot;
    }

    get fun get_time(): Int {
        return now();
    }
}
