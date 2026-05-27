const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { fileTypeFromFile } = require("file-type");
const uploadDir = path.join(__dirname, "../uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}
const ALLOWED_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
  "audio/wav",
];
const ALLOWED_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".mp4",
  ".webm",
  ".mp3",
  ".wav",
];
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const timestamp = Date.now();
    // sanitize filename
    const safeName = file.originalname
      .replace(/[^a-zA-Z0-9.\-_]/g, "_")
      .replace(/\s+/g, "_");
    cb(null, `${timestamp}_${safeName}`);
  },
});
const upload = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return cb(new Error("Invalid file extension"));
    }
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return cb(new Error("Invalid MIME type"));
    }
    cb(null, true);
  },
});
// 🔥 MAGIC BYTE VALIDATION
const validateUploadedFile = async (filePath) => {
  const type = await fileTypeFromFile(filePath);
  if (!type) {
    throw new Error("Unable to determine file type");
  }
  if (!ALLOWED_MIME_TYPES.includes(type.mime)) {
    throw new Error("Spoofed or invalid file detected");
  }
  return true;
};
module.exports = { upload, validateUploadedFile };
