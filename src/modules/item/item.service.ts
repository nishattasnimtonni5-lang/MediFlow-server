import { Item } from "./item.interface.js";


let items: Item[] = [];
const createItem = (name: string): Item => {
  const newItem: Item = {
    id: Date.now(),
    name,
  };
  items.push(newItem);
  return newItem;
};
const getItems = (): Item[] => {
  return items;
};
const getItemById = (id: number): Item | undefined => {
  return items.find((item) => item.id === id);
};
const updateItem = (
  id: number,
  name: string,
): Item | undefined => {
  const item = items.find((item) => item.id === id);
  if (!item) {
    return undefined;
  }
  item.name = name;
  return item;
};
const deleteItem = (id: number): Item | undefined => {
  const itemIndex = items.findIndex((item) => item.id === id);
  if (itemIndex === -1) {
    return undefined;
  }
  const [deletedItem] = items.splice(itemIndex, 1);
  return deletedItem;
};
export const itemService = {
  createItem,
  getItems,
  getItemById,
  updateItem,
  deleteItem,
};