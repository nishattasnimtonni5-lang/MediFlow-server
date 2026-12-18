import { Request, Response } from "express";

import FormData from "form-data";
import axios from "axios";

const IMGBB_UPLOAD_URL = "https://api.imgbb.com/1/upload";

export const uploadImage = async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No image provided",
      });
    }

    if (!req.file.mimetype?.startsWith("image/")) {
      return res.status(400).json({
        success: false,
        message: "Only image files are allowed",
      });
    }

    const apiKey = process.env.IMGBB_API_KEY?.trim();
    if (!apiKey) {
      console.error("Image upload error: IMGBB_API_KEY is not configured");
      return res.status(500).json({
        success: false,
        message: "Image upload service is not configured",
      });
    }

    const formData = new FormData();

    formData.append("image", req.file.buffer, {
      filename: req.file.originalname,
      contentType: req.file.mimetype,
    });

    const response = await axios.post(
      `${IMGBB_UPLOAD_URL}?key=${encodeURIComponent(apiKey)}`,
      formData,
      {
        headers: formData.getHeaders(),
      },
    );

    const imageUrl = response.data?.data?.url;
    if (typeof imageUrl !== "string" || !imageUrl) {
      console.error("Image upload error: ImgBB response did not include a URL");
      return res.status(502).json({
        success: false,
        message: "Image upload failed",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Image uploaded successfully",
      data: {
        url: imageUrl,
      },
    });
  } catch (error: unknown) {
    const upstreamMessage =
      axios.isAxiosError(error) &&
      typeof error.response?.data?.error?.message === "string"
        ? error.response.data.error.message
        : undefined;

    console.error(
      "Image upload error:",
      upstreamMessage ||
        (error instanceof Error ? error.message : "Unknown error"),
    );

    return res.status(502).json({
      success: false,
      message: upstreamMessage
        ? `Image upload failed: ${upstreamMessage}`
        : "Image upload failed",
    });
  }
};