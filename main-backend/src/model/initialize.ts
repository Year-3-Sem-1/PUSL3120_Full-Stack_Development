import * as models from './index.js';

export async function initializeModels() {
  for (const model of Object.values(models)) {
    await model.createCollection();
    await model.createIndexes();
  }
  return Object.keys(models).length;
}
