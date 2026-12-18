import type { RequestHandler } from 'express';
import { itemService } from './item.service.js';
import sendResponse from '../../utils/sendResponse.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../errors/AppError.js';


export const createItem: RequestHandler = catchAsync(
  async (req, res) => {
    const { name } = req.body as { name: string };
    if (!name || typeof name !== 'string') {
      throw new AppError(400, 'Item name is required');
    }
    const item = itemService.createItem(name);
    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Item created successfully',
      data: item,
    });
  },
);
export const getItems: RequestHandler = catchAsync(
  async (req, res) => {
    const items = itemService.getItems();
    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Items retrieved successfully',
      data: items,
    });
  },
);
export const getItemById: RequestHandler = catchAsync(
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      throw new AppError(400, 'Invalid item ID');
    }
    const item = itemService.getItemById(id);
    if (!item) {
      throw new AppError(404, 'Item not found');
    }
    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Item retrieved successfully',
      data: item,
    });
  },
);
export const updateItem: RequestHandler = catchAsync(
  async (req, res) => {
    const id = Number(req.params.id);
    const { name } = req.body as { name: string };
    if (!Number.isInteger(id)) {
      throw new AppError(400, 'Invalid item ID');
    }
    if (!name || typeof name !== 'string') {
      throw new AppError(400, 'Item name is required');
    }
    const item = itemService.updateItem(id, name);
    if (!item) {
      throw new AppError(404, 'Item not found');
    }
    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Item updated successfully',
      data: item,
    });
  },
);
export const deleteItem: RequestHandler = catchAsync(
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      throw new AppError(400, 'Invalid item ID');
    }
    const item = itemService.deleteItem(id);
    if (!item) {
      throw new AppError(404, 'Item not found');
    }
    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Item deleted successfully',
      data: item,
    });
  },
);