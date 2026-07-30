const crypto = require('crypto');
const db = require("../config/db");


const generateTransactionReference = () => {
    // return 'TXN' + Date.now() + Math.random().toString(36).substr(2, 5).toUpperCase();
    const timestamp = Date.now();
    const random = crypto.randomBytes(4).toString('hex').toUpperCase();
    return `TXN${timestamp}${random}`;
}





module.exports = {
    generateTransactionReference
}