import { Router } from "express";
import multer from "multer";
import { uploadImage } from "./upload.controller.js";


const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

router.post(
  "/",
  (req, res, next) => {
    upload.single("image")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        const message =
          err.code === "LIMIT_FILE_SIZE"
            ? "Image must be 5MB or smaller"
            : err.message;
        res.status(400).json({ success: false, message });
        return;
      }
      if (err) {
        next(err);
        return;
      }
      next();
    });
  },
  uploadImage,
);

export default router;