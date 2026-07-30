const db = require("../../../config/db");
const config = require("../../../config/config");
const  logger = require("../../../winston");
const axios = require("axios");

const { generateToken, hashPin, comparePin, hashPassword, comparePassword } = require('../../../middleware/auth');
const moment = require("moment");




const studentRegistrationController = {


    //.....................Get institutions ...........................
    institutions: async (req, res) => {

        try {

            const institutions = await db('institutions')
                .select('id', 'name')

            res.status(201).json({
                success: true,
                message: '',
                data: {
                    institutions
                }
            });

        }catch (error) {
            logger.error('Student registration controller Institutions');
            logger.error(error)
            console.error(error.message);
            res.status(500).json({
                success: false,
                message: 'Failed to get institutions.'
            });
        } // ./Catch block
    }, // ./Get institutions

    //......................Register A Student ...........................
    register: async (req, res) => {
        const trx = await db.transaction();

        const {
            name,
            gender,
            level,
            institution_id,
            pin,
            photo_url,
            facial_id
        } = req.body;

        try {

            // Check agent status and permissions
            const agent = await trx('field_agents')
                .where('id', req.user.id)
                .first();

            if (!agent || agent.status !== 'active') {
                await trx.rollback();
                return res.status(403).json({
                    success: false,
                    message: 'Your account is not authorized to register students'
                });
            }

            if (!agent.can_register_students) {
                await trx.rollback();
                return res.status(403).json({
                    success: false,
                    message: 'You do not have permission to register students'
                });
            }

            // Check daily registration limit
            const today = new Date().toISOString().split('T')[0];
            let registrationsToday = agent.registrations_today;

            if (new Date(agent.last_registration_date).toISOString().split('T')[0] !== today) {
                // Reset counter for new day
                registrationsToday = 0;
            }

            if (registrationsToday >= agent.daily_registration_limit) {
                await trx.rollback();
                return res.status(429).json({
                    success: false,
                    message: 'Daily registration limit reached. Please try again tomorrow.'
                });
            }

            // Check if phone already exists


            // Generate unique card number
            let cardNumber;
            let attempts = 0;

            while (attempts < 100) {
                cardNumber = Math.floor(10000000 + Math.random() * 90000000).toString() + `${new Date().getFullYear()%100}`;

                const existing = await db('users').where('card_number', cardNumber).first();
               if (!!existing === false) break; // Stop loop if card is unique in database
                attempts++;
            }

            // Hash PIN
            const pinHash = await hashPin(pin);

            //Generate Fake Phone number for student
            const phone = Date.now() + `-${req.user.id}`;

            //Calculate expiration date base on Level
            const now = new Date()
            let yearsToAdd = 0

            switch (level) {
                case 'Level 1':
                    yearsToAdd = 3
                    break
                case 'Level 2':
                    yearsToAdd = 2
                    break
                case 'Level 3':
                    yearsToAdd = 1
                    break
                default:
                    throw new Error('Invalid level')
            }

            const expiryDate = new Date(now.setFullYear(now.getFullYear() + yearsToAdd))

            // Insert student user
            const [userId] = await trx('users').insert({
                name,
                gender,
                level,
                institution_id,
                pin_hash: pinHash,
                photo_url,

                phone,
                card_number: cardNumber,
                year_of_completion: expiryDate,
                user_type: 'student',
                status: 'active',
                phone_verified: true,

                created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                updated_at: moment().format("YYYY-MM-DD HH:mm:ss")

            });

            // Insert face verification data
            await trx('face_verifications').insert({
                user_id: userId,
                registered_by: req.user.id,
                facial_id,
                status: 'active',
                expires_at: expiryDate,
            });

            // Update agent statistics
            await trx('field_agents')
                .where('id', req.user.id)
                .update({
                    registrations_today: registrationsToday + 1,
                    last_registration_date: today,
                    total_registrations: agent.total_registrations + 1,
                    updated_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                });

            await trx.commit();

            // Get created user data (without sensitive info)
            const newStudent = await db('users')
                .select(
                    'id', 'name', 'card_number','status',
                    'institution_id', 'photo_url',
                    'year_of_completion', 'created_at'
                )
                .where('id', userId)
                .first();


            res.status(201).json({
                success: true,
                message: 'Student registered successfully',
                data: {
                    student: newStudent,
                }
            });


        }catch (error) {
            await trx.rollback();
            logger.error('Student registration controller register');
            logger.error(error)
            console.error('Student registration error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to register student. Please try again.'
            });

            //Delete facial ID
            await axios.get(`https://api.faceio.net/deletefacialid?key=${config.security.faceIdAPIKey}&fid=${facial_id}`, {
                headers: {
                    "Content-Type": "application/json"
                }
            })
        } // ./Catch block
    }, // ./Register


    //.....................Get Registered Students ...........................
    getStudents: async (req, res) => {

        try {

            const agentId = req.user.id;
            const { page = 1, limit = 20, search = '' } = req.query;

            const offset = (page - 1) * limit;

            let query = db('users')
                .select(
                    'users.id',
                    'users.name',
                    'users.card_number',
                    'users.status',
                    'users.gender',
                    'users.level',
                    'users.photo_url',
                    'users.year_of_completion',
                    'users.created_at',
                )
                .leftJoin('face_verifications', function() {
                    this.on('users.id', '=', 'face_verifications.user_id')
                        .andOn('face_verifications.registered_by', '=', db.raw('?', [agentId]));
                })
                .where('users.user_type', 'student')
                .whereExists(function() {
                    this.select('*')
                        .from('face_verifications')
                        .whereRaw('face_verifications.user_id = users.id')
                        .andWhere('face_verifications.registered_by', agentId);
                });

            // Add search filter
            if (search) {
                query = query.where(function() {
                    this.where('users.name', 'like', `%${search}%`)
                        .orWhere('users.card_number', 'like', `%${search}%`);
                });
            }

            // Get total count
            const [{ count }] = await query.clone().count('* as count');

            // Get paginated results
            const students = await query
                .orderBy('users.created_at', 'desc')
                .limit(limit)
                .offset(offset);


            res.json({
                success: true,
                data: {
                    students,
                    pagination: {
                        page: parseInt(page),
                        limit: parseInt(limit),
                        total: count,
                        pages: Math.ceil(count / limit)
                    }
                }
            });

        }catch (error) {
            logger.error('Student registration controller get students');
            logger.error(error)
            console.error('Get students error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch students'
            });
        } // ./Catch block
    }, // ./Get Registered Students


    //.....................Get student details ...........................
    studentDetails: async (req, res) => {

        try {

            const agentId = req.user.id;
            const studentId = req.params.id;

            const student = await db('users')
                .select(
                    'users.*',
                    'face_verifications.status as face_status',
                    'face_verifications.verification_count',
                    'face_verifications.updated_at as last_used_at',
                    'face_verifications.created_at as face_registered_at'
                )
                .leftJoin('face_verifications', function() {
                    this.on('users.id', '=', 'face_verifications.user_id')
                        .andOn('face_verifications.registered_by', '=', db.raw('?', [agentId]));
                })
                .where('users.id', studentId)
                .where('users.user_type', 'student')
                .first();

            if (!student) {
                return res.status(404).json({
                    success: false,
                    message: 'Student not found or not registered by you'
                });
            }


            //Get Institution
            const institution = await db('institutions')
                .join('regions', 'institutions.regionId', 'regions.id')
                .select('institutions.name as institution', 'regions.name as region')
                .where('institutions.id', student.institution_id)
                .first();


            // Remove sensitive data
            delete student.pin_hash;
            delete student.phone;
            delete student.pone_verified;
            delete student.createdAt;
            delete student.failed_login_attempts;
            delete student.locked_until;
            delete student.last_login_at;
            delete student.face_registered_at;
            delete student.updated_at;
            delete student.institution_id;

            //Add institution and region to student details
            student.institution = institution.institution;
            student.region = institution.region;

            res.json({
                success: true,
                data: {
                    student
                }
            });


        }catch (error) {
            logger.error('Student registration controller student details');
            logger.error(error)
            console.error('Get student error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch student details'
            });
        } // ./Catch block
    }, // ./Get student details


}



module.exports = studentRegistrationController;