const cloudinary = require('cloudinary').v2;
const config = require('./config');

// Configure Cloudinary
cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
});

// Upload passport photo
const uploadPassportPhoto = async (fileBuffer, userId, options = {}) => {
    try {
        const uploadOptions = {
            folder: config.cloudinary.folders.passportPhotos,
            public_id: `user_${userId}_${Date.now()}`,
            resource_type: 'image',
            format: 'jpg',
            quality: 'auto:good',
            width: 400,
            height: 400,
            crop: 'fill',
            gravity: 'face',
            ...options
        };

        const result = await cloudinary.uploader.upload_stream(
            uploadOptions,
            (error, result) => {
                if (error) throw error;
                return result;
            }
        );

        return new Promise((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
                uploadOptions,
                (error, result) => {
                    if (error) {
                        reject(error);
                    } else {
                        resolve({
                            publicId: result.public_id,
                            url: result.secure_url,
                            width: result.width,
                            height: result.height,
                            format: result.format,
                            bytes: result.bytes
                        });
                    }
                }
            );
            uploadStream.end(fileBuffer);
        });
    } catch (error) {
        throw new Error(`Failed to upload passport photo: ${error.message}`);
    }
};

// Upload document
const uploadDocument = async (fileBuffer, userId, documentType, options = {}) => {
    try {
        const uploadOptions = {
            folder: config.cloudinary.folders.documents,
            public_id: `${documentType}_${userId}_${Date.now()}`,
            resource_type: 'auto',
            quality: 'auto:good',
            ...options
        };

        return new Promise((resolve, reject) => {
            const uploadStream = cloudinary.uploader.upload_stream(
                uploadOptions,
                (error, result) => {
                    if (error) {
                        reject(error);
                    } else {
                        resolve({
                            publicId: result.public_id,
                            url: result.secure_url,
                            width: result.width,
                            height: result.height,
                            format: result.format,
                            bytes: result.bytes,
                            resourceType: result.resource_type
                        });
                    }
                }
            );
            uploadStream.end(fileBuffer);
        });
    } catch (error) {
        throw new Error(`Failed to upload document: ${error.message}`);
    }
};

// Delete image
const deleteImage = async (publicId) => {
    try {
        const result = await cloudinary.uploader.destroy(publicId);
        return result;
    } catch (error) {
        throw new Error(`Failed to delete image: ${error.message}`);
    }
};

// Generate transformation URL
const getTransformedUrl = (publicId, transformations = {}) => {
    return cloudinary.url(publicId, {
        secure: true,
        ...transformations
    });
};

// Get optimized passport photo URL
const getOptimizedPassportPhotoUrl = (publicId, size = '200x200') => {
    const [width, height] = size.split('x');
    return cloudinary.url(publicId, {
        secure: true,
        width: parseInt(width),
        height: parseInt(height),
        crop: 'fill',
        gravity: 'face',
        quality: 'auto:good',
        format: 'auto'
    });
};

// Generate signed upload parameters for direct uploads from frontend
const generateSignedUploadParams = (folder, publicIdPrefix = '') => {
    const timestamp = Math.round((new Date()).getTime() / 1000);
    const params = {
        timestamp,
        folder,
        public_id: `${publicIdPrefix}${timestamp}`,
        quality: 'auto:good'
    };

    // Add passport photo specific params if it's for passport photos
    if (folder === config.cloudinary.folders.passportPhotos) {
        params.width = 400;
        params.height = 400;
        params.crop = 'fill';
        params.gravity = 'face';
        params.format = 'jpg';
    }

    const signature = cloudinary.utils.api_sign_request(params, config.cloudinary.apiSecret);

    return {
        ...params,
        signature,
        api_key: config.cloudinary.apiKey,
        cloud_name: config.cloudinary.cloudName
    };
};

// Validate image file
const validateImageFile = (file) => {
    const errors = [];

    // Check file size
    if (file.size > config.upload.maxFileSize) {
        errors.push(`File size too large. Maximum size is ${config.upload.maxFileSize / (1024 * 1024)}MB`);
    }

    // Check file type
    if (!config.upload.allowedImageTypes.includes(file.mimetype)) {
        errors.push(`Invalid file type. Allowed types: ${config.upload.allowedImageTypes.join(', ')}`);
    }

    return {
        isValid: errors.length === 0,
        errors
    };
};

module.exports = {
    cloudinary,
    uploadPassportPhoto,
    uploadDocument,
    deleteImage,
    getTransformedUrl,
    getOptimizedPassportPhotoUrl,
    generateSignedUploadParams,
    validateImageFile
};