const express = require('express');
const cors = require('cors');
const app = express();
const helmet = require('helmet');
const morgan = require('morgan');
const runMigration = require("./models/index");
const rateLimit = require('express-rate-limit');
const cron = require('node-cron');
const db = require("./config/db");
const config = require("./config/config");
const logger = require("./winston");
const { pollPendingLoads } = require("./cron");

// Rate limiting
const limiter = rateLimit({
    windowMs: config.security.rateLimiting.windowMs,
    max: config.security.rateLimiting.maxRequests,
    message: {
        error: 'Too many requests from this IP, please try again later.'
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(limiter);

// HTTP request logging
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev')); // or 'combined', 'dev', 'tiny', etc.

// ============= CRON JOBS =============

// Schedule Paystack polling every 15 minutes
// Cron pattern: minute hour day month day-of-week
// */15 * * * * = every 15 minutes
cron.schedule('*/5 * * * *', async () => {

    try {
        await pollPendingLoads();
    } catch (error) {
        logger.error('Cron job failed:', error);
    }
});





//Set TimeZone
process.env.TZ = 'Africa/Accra';


//Create database tables
(async () => {
    // await db.raw(`SET time_zone = 'UTC';`);
    await db.raw("SET FOREIGN_KEY_CHECKS=0");
    await runMigration();
    await db.raw("SET FOREIGN_KEY_CHECKS=1");
})()

const port = process.env.port || 3000;

//Load Routes
const authRouter = require("./src/routes/auth/authRouter");
const transactionRouter = require("./src/routes/transactions/transactionsRouter");
const walletRouter = require("./src/routes/transactions/wallet/walletRouter");
const profileRouter = require("./src/routes/profile/profileRouter");

//wallet load router
const walletLoadRouter = require('./src/routes/walletRouter');

const agentRouter = require("./src/routes/fieldAgents/agentIndexRouter");
const studentRegistrationRouter = require("./src/routes/fieldAgents/studentRegistrationRoutes");

const merchantTransactionRouter = require("./src/routes/merchants/merchantTransactionRouter");

const adminRouter = require('./src/routes/admin/adminRouter');


//Use Routes
app.use("/auth", authRouter);
app.use("/transactions", transactionRouter);
app.use("/wallets", walletRouter);
app.use("/profile", profileRouter);

app.use("/agent", agentRouter );
app.use("/agent/students", studentRegistrationRouter );

app.use('/wallet-loads', walletLoadRouter);

app.use("/merchant/transactions", merchantTransactionRouter);

app.use('/admin', adminRouter)

//404 handler
app.use((req, res, next) => {
    res.status(400).send('404');
})


//Handle errors
app.use((err, req, res, next) => {

    logger.error(err.message, err);
    res.status(400).send('Sorry, something went wrong');
});


if (process.env.NODE_ENV !== 'production'){
    app.listen(port, () => {
        logger.info(`server running on port ${port}`);
    })
}else app.listen();