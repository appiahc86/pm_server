const db = require("../../../config/db");
const logger = require("../../../winston");

const institutionController = {

    //..................... Get all regions ...........................
    getAllRegions: async (req, res) => {
        try {
            const regions = await db('regions')
                .select('*')
                .orderBy('name', 'asc');

            // Get institution count for each region
            const regionsWithCounts = await Promise.all(
                regions.map(async (region) => {
                    const [{ count }] = await db('institutions')
                        .where('regionId', region.id)
                        .count('* as count');
                    return {
                        ...region,
                        institutionCount: count
                    };
                })
            );

            res.json({
                data: {
                    success: true,
                    regions: regionsWithCounts
                }
            });

        } catch (error) {
            logger.error('Admin - Get all regions');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to fetch regions.'
            });
        }
    },

    //..................... Create region ...........................
    createRegion: async (req, res) => {
        try {
            const { name } = req.body;

            // Check if region already exists
            const existingRegion = await db('regions')
                .where('name', name)
                .first();

            if (existingRegion) {
                return res.status(400).json({
                    success: false,
                    message: 'Region already exists'
                });
            }

            const [regionId] = await db('regions').insert({
                name
            });

            res.json({
                data: {
                    success: true,
                    message: 'Region created successfully',
                    regionId
                }
            });

        } catch (error) {
            logger.error('Admin - Create region');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to create region.'
            });
        }
    },

    //..................... Update region ...........................
    updateRegion: async (req, res) => {
        try {
            const { name } = req.body;
            const regionId = req.body.id;

            const region = await db('regions').where('id', regionId).first();

            if (!region) {
                return res.status(400).json({
                    success: false,
                    message: 'Region not found'
                });
            }

            // Check if new name already exists
            const existingRegion = await db('regions')
                .where('name', name)
                .whereNot('id', regionId)
                .first();

            if (existingRegion) {
                return res.status(400).json({
                    success: false,
                    message: 'Region name already exists'
                });
            }

            await db('regions')
                .where('id', regionId)
                .update({ name });

            res.json({
                data: {
                    success: true,
                    message: 'Region updated successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Update region');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to update region.'
            });
        }
    },

    //..................... Delete region ...........................
    deleteRegion: async (req, res) => {
        try {
            const regionId = req.params.id;

            const region = await db('regions').where('id', regionId).first();

            if (!region) {
                return res.status(400).json({
                    success: false,
                    message: 'Region not found'
                });
            }

            // Check if region has institutions
            const count  = await db('institutions')
                .where('regionId', regionId)
                .first();

            if (count) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot delete region with existing institutions.'
                });
            }

            await db('regions').where('id', regionId).delete();

            res.json({
                data: {
                    success: true,
                    message: 'Region deleted successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Delete region');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to delete region.'
            });
        }
    },

    //..................... Get all institutions ...........................
    getAllInstitutions: async (req, res) => {
        try {
            // const {
            //     page = 1,
            //     limit = 20,
            //     regionId,
            //     search
            // } = req.query;
            //
            // const offset = (page - 1) * limit;
            //
            // let query = db('institutions')
            //     .select(
            //         'institutions.*',
            //         'regions.name as region_name'
            //     )
            //     .leftJoin('regions', 'institutions.regionId', 'regions.id');
            //
            // if (regionId) {
            //     query = query.where('institutions.regionId', regionId);
            // }
            //
            // if (search) {
            //     query = query.where('institutions.name', 'like', `%${search}%`);
            // }
            //
            // // Get total count
            // const countQuery = query.clone();
            // const [{ count }] = await countQuery.count('* as count');
            //
            // // Get paginated results
            // const institutions = await query
            //     .orderBy('institutions.name', 'asc')
            //     .limit(limit)
            //     .offset(offset);
            //
            // // Get counts for each institution
            // const institutionsWithCounts = await Promise.all(
            //     institutions.map(async (institution) => {
            //         const [userCount] = await db('users')
            //             .where('institution_id', institution.id)
            //             .count('* as count');
            //
            //         const [merchantCount] = await db('merchants')
            //             .where('institutionId', institution.id)
            //             .count('* as count');
            //
            //         const [agentCount] = await db('field_agents')
            //             .where('institution_id', institution.id)
            //             .count('* as count');
            //
            //         return {
            //             ...institution,
            //             userCount: userCount.count,
            //             merchantCount: merchantCount.count,
            //             agentCount: agentCount.count
            //         };
            //     })
            // );

            // res.json({
            //     data: {
            //         success: true,
            //         institutions: institutionsWithCounts,
            //         pagination: {
            //             page: parseInt(page),
            //             limit: parseInt(limit),
            //             total: count,
            //             pages: Math.ceil(count / limit)
            //         }
            //     }
            // });
            const institutions = await db('institutions')
                .leftJoin('regions', 'institutions.regionId', 'regions.id')
                .select('institutions.*', 'regions.name as region');

            res.json({
                data: {
                    success: true,
                    institutions,
                }
            });


        } catch (error) {
            logger.error('Admin - Get all institutions');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch institutions.'
            });
        }
    },


    //..................... Create institution ...........................
    createInstitution: async (req, res) => {
        try {
            const { name, regionId } = req.body;

            // Check if region exists
            const region = await db('regions').where('id', regionId).first();
            if (!region) {
                return res.status(400).json({
                    success: false,
                    message: 'Region not found'
                });
            }

            // Check if institution already exists
            const existingInstitution = await db('institutions')
                .where('name', name)
                .where('regionId', regionId)
                .first();

            if (existingInstitution) {
                return res.status(400).json({
                    success: false,
                    message: 'Institution already exists in this region'
                });
            }

            const [institutionId] = await db('institutions').insert({
                name,
                regionId
            });

            res.json({
                data: {
                    success: true,
                    message: 'Institution created successfully',
                    institutionId,
                    region: region.name
                }
            });

        } catch (error) {
            logger.error('Admin - Create institution');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to create institution.'
            });
        }
    },

    //..................... Update institution ...........................
    updateInstitution: async (req, res) => {
        try {
            const { id, name, regionId } = req.body;
            const institutionId = req.params.id;

            const institution = await db('institutions').where('id', id).first();

            if (!institution) {
                return res.status(404).json({
                    success: false,
                    message: 'Institution not found'
                });
            }

            // Check if region exists if being updated
            if (regionId) {
                const region = await db('regions').where('id', regionId).first();
                if (!region) {
                    return res.status(404).json({
                        success: false,
                        message: 'Region not found'
                    });
                }
            }

            // Check if new name already exists in the same region
            if (name || regionId) {
                const existingInstitution = await db('institutions')
                    .where('name', name || institution.name)
                    .where('regionId', regionId || institution.regionId)
                    .whereNot('id', id)
                    .first();

                if (existingInstitution) {
                    return res.status(400).json({
                        success: false,
                        message: 'Institution name already exists in this region'
                    });
                }
            }

            await db('institutions')
                .where('id', id)
                .update({
                    name,
                    regionId,
                });

            res.json({
                data: {
                    success: true,
                    message: 'Institution updated successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Update institution');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to update institution.'
            });
        }
    },

    //..................... Delete institution ...........................
    deleteInstitution: async (req, res) => {
        try {
            const institutionId = req.params.id;

            const institution = await db('institutions').where('id', institutionId).first();

            if (!institution) {
                return res.status(400).json({
                    success: false,
                    message: 'Institution not found'
                });
            }

            // Check if institution has users
            const userCount = await db('users')
                .where('institution_id', institutionId)
                .first();

            if (userCount) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot delete institution with existing users.'
                });
            }

            const merchantCount = await db('merchants')
                .where('institutionId', institutionId)
                .first();
            if (merchantCount) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot delete institution with existing merchants'
                });
            }

            const agentCount = await db('field_agents')
                .where('institution_id', institutionId)
                .first();
            if (agentCount) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot delete institution with existing agents.'
                });
            }

            await db('institutions').where('id', institutionId).delete();

            res.json({
                data: {
                    success: true,
                    message: 'Institution deleted successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Delete institution');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to delete institution.'
            });
        }
    },

    //..................... Get institution statistics ...........................
    getInstitutionStats: async (req, res) => {
        try {
            const totalInstitutions = await db('institutions').count('* as count').first();
            const totalRegions = await db('regions').count('* as count').first();

            res.json({
                data: {
                    success: true,
                    stats: {
                        totalInstitutions: totalInstitutions.count,
                        totalRegions: totalRegions.count
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get institution stats');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch institution statistics.'
            });
        }
    }

};

module.exports = institutionController;
