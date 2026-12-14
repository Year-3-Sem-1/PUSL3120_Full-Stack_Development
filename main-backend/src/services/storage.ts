import { randomBytes } from 'node:crypto';
import {
  BlobSASPermissions,
  BlobServiceClient,
  StorageSharedKeyCredential,
  generateBlobSASQueryParameters,
} from '@azure/storage-blob';
import type { AppConfig } from '../config/env.js';
import { HttpError } from '../utils/http-error.js';

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

export const ALLOWED_IMAGE_MIME_TYPES = new Set(Object.keys(MIME_TO_EXTENSION));
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function parseSharedKeyFromConnectionString(connectionString: string): StorageSharedKeyCredential | null {
  const parts = new Map<string, string>();
  for (const segment of connectionString.split(';')) {
    const separator = segment.indexOf('=');
    if (separator > 0) {
      parts.set(segment.slice(0, separator).trim(), segment.slice(separator + 1).trim());
    }
  }
  const accountName = parts.get('AccountName');
  const accountKey = parts.get('AccountKey');
  if (!accountName || !accountKey) return null;
  return new StorageSharedKeyCredential(accountName, accountKey);
}

function isPublicAccessError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = 'code' in error ? String(error.code) : '';
  return code === 'PublicAccessNotPermitted' || code === 'AuthorizationPermissionMismatch';
}

export async function uploadMenuImage(
  config: AppConfig,
  file: { buffer: Buffer; mimetype: string },
): Promise<{ imageUrl: string }> {
  if (!config.azureStorageConnectionString) {
    throw new HttpError(503, 'IMAGE_STORAGE_NOT_CONFIGURED');
  }

  const extension = MIME_TO_EXTENSION[file.mimetype];
  if (!extension) {
    throw new HttpError(400, 'UNSUPPORTED_IMAGE_TYPE');
  }

  const blobServiceClient = BlobServiceClient.fromConnectionString(config.azureStorageConnectionString);
  const containerClient = blobServiceClient.getContainerClient(config.azureContainerName);

  try {
    await containerClient.createIfNotExists({ access: 'blob' });
  } catch (error) {
    if (!isPublicAccessError(error)) throw error;
    await containerClient.createIfNotExists();
  }

  const blobName = `menu/${Date.now()}-${randomBytes(8).toString('hex')}.${extension}`;
  const blockBlobClient = containerClient.getBlockBlobClient(blobName);

  await blockBlobClient.uploadData(file.buffer, {
    blobHTTPHeaders: {
      blobContentType: file.mimetype,
      blobCacheControl: 'public, max-age=31536000, immutable',
    },
  });

  const properties = await containerClient.getProperties();
  if (properties.blobPublicAccess === 'blob' || properties.blobPublicAccess === 'container') {
    return { imageUrl: blockBlobClient.url };
  }

  const credential = parseSharedKeyFromConnectionString(config.azureStorageConnectionString);
  if (!credential) {
    return { imageUrl: blockBlobClient.url };
  }

  const startsOn = new Date(Date.now() - 5 * 60_000);
  const expiresOn = new Date(Date.now() + 10 * 365 * 24 * 60 * 60 * 1000);
  const sasToken = generateBlobSASQueryParameters(
    {
      containerName: config.azureContainerName,
      blobName,
      permissions: BlobSASPermissions.parse('r'),
      startsOn,
      expiresOn,
    },
    credential,
  ).toString();

  return { imageUrl: `${blockBlobClient.url}?${sasToken}` };
}
