import { Injectable } from '@nestjs/common';
import { mkdir, readFile, unlink, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { AppConfigService } from '../../config/app-config.service';
import { type StorageService, type StoredObject } from './storage.port';

@Injectable()
export class LocalDiskStorage implements StorageService {
  constructor(private readonly config: AppConfigService) {}

  private resolve(key: string): string {
    const root = path.resolve(this.config.storageRoot);
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep) && full !== root) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  async put(key: string, data: Buffer, contentType: string): Promise<StoredObject> {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
    return { key, size: data.byteLength, contentType };
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.resolve(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await mkdir(this.config.storageRoot, { recursive: true });
      return true;
    } catch {
      return false;
    }
  }
}
