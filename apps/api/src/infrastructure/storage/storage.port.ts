export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');

export type StoredObject = {
  key: string;
  size: number;
  contentType: string;
};

export interface StorageService {
  put(key: string, data: Buffer, contentType: string): Promise<StoredObject>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  healthCheck(): Promise<boolean>;
}
