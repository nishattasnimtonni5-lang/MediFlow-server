import { Router } from 'express';
import { createItem, deleteItem, getItemById, getItems, updateItem } from './item/item.controller.js';



const router = Router();

router.post('/', createItem);
router.get('/', getItems);
router.get('/:id', getItemById);
router.put('/:id', updateItem);
router.delete('/:id', deleteItem);

export const ItemRoutes = router;