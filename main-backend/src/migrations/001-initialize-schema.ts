import { initializeModels } from '../model/initialize.js';

export const initializeSchema = {
  id: '001-initialize-schema',
  async up() {
    await initializeModels();
  },
};
