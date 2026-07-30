const Region = require("./Region");
const Institution = require("./Institution");
const User = require("./User");
const FaceVerification = require("./FaceVerification");
const WalletLoad = require("./WalletLoad");
const Transaction = require("./Transaction");
const AdminUser = require("./AdminUser");
const Merchant = require("./Merchant");
const Otp = require("./Otp");
const SmsLog = require("./SmsLog");
const FieldAgent = require("./FieldAgent");
const { createBalanceUpdateTrigger } = require("./triggers");

const migrations =  [
    Region, Institution, User, FaceVerification, WalletLoad, Transaction, AdminUser,
    Merchant, Otp, SmsLog, FieldAgent
]

const runMigrations = async () => {

    for (const migration of migrations) {
        await migration();
    }

    // Create triggers after all tables are created
    await createBalanceUpdateTrigger();

    console.log('Database Connected')
}

module.exports = runMigrations;