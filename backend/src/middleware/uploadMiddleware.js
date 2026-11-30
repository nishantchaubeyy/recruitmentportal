const multer = require('multer');
const { detectFileType } = require('../utils/fileType');

const MB = 1024 * 1024;

const ALLOWED = {
  pdf: ['application/pdf', 'application/x-pdf', 'application/octet-stream'],
  image: ['image/jpeg', 'image/png', 'image/webp'],
  document: [
    'application/pdf',
    'application/x-pdf',
    'application/octet-stream',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png'
  ],
  resume: [
    'application/pdf',
    'application/x-pdf',
    'application/octet-stream',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
};

const MESSAGES = {
  pdf: 'Only PDF files are accepted.',
  image: 'Only JPEG, PNG, and WebP image files are accepted.',
  document: 'Only PDF, Word, JPG, and PNG files are accepted.',
  resume: 'Only PDF and Word documents (.pdf, .doc, .docx) are accepted.'
};

function buildUploader(kind, maxMb) {
  const multerInstance = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * MB, files: 1, fields: 20, parts: 30 },
    fileFilter: (req, file, cb) => {
      const declared = (file.mimetype || '').toLowerCase().replace('image/jpg', 'image/jpeg');
      if (ALLOWED[kind].includes(declared)) return cb(null, true);
      const ext = (file.originalname || '').toLowerCase();
      if ((kind === 'resume' || kind === 'document' || kind === 'pdf') && (ext.endsWith('.pdf') || ext.endsWith('.doc') || ext.endsWith('.docx'))) {
        return cb(null, true);
      }
      return cb(new Error(MESSAGES[kind]));
    }
  });

  const getMiddleware = (field) => [
    multerInstance.single(field),
    (req, res, next) => {
      if (!req.file) return next();
      const detected = detectFileType(req.file.buffer);
      const validMimes = ALLOWED[kind].filter(m => m !== 'application/octet-stream' && m !== 'application/x-pdf');
      if (!detected || !validMimes.includes(detected.mime)) {
        return res.status(400).json({ error: `${MESSAGES[kind]} The uploaded file content does not match an allowed type.` });
      }
      req.file.mimetype = detected.mime;
      req.file.detectedExt = detected.ext;
      return next();
    }
  ];

  // Support both uploader('field') and uploader.single('field')
  const fn = (field) => getMiddleware(field);
  fn.single = (field) => getMiddleware(field);
  return fn;
}

const pdfUpload = buildUploader('pdf', 10);
const imageUpload = buildUploader('image', 10);
const documentUpload = buildUploader('document', 5);
const resumeUpload = buildUploader('resume', 10);

module.exports = pdfUpload;
module.exports.upload = pdfUpload;
module.exports.pdfUpload = pdfUpload;
module.exports.imageUpload = imageUpload;
module.exports.documentUpload = documentUpload;
module.exports.resumeUpload = resumeUpload;
module.exports.MulterError = multer.MulterError;
