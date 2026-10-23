import multer from 'multer';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 7, parts: 8, fieldSize: 1024 },
  fileFilter: (_req, file, callback) => {
    if (file.mimetype !== 'image/jpeg') return callback(new Error('Selfie must be a JPEG image.'));
    return callback(null, true);
  },
}).single('selfie');

export default function selfieUpload(req, res, next) {
  if (!req.is('multipart/form-data'))
    return res
      .status(400)
      .json({ message: 'A live selfie and GPS are required. Open check-in on your phone.' });
  return upload(req, res, (error) => {
    if (error)
      return res.status(400).json({
        message:
          error.code === 'LIMIT_FILE_SIZE' ? 'Selfie must be 5 MB or smaller.' : error.message,
      });
    if (!req.file)
      return res
        .status(400)
        .json({ message: 'Take a selfie with your camera before checking in.' });
    return next();
  });
}
