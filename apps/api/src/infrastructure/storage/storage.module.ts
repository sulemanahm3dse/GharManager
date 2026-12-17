import { Global, Module } from '@nestjs/common';
import { LocalDiskStorage } from './local-disk.storage';
import { STORAGE_SERVICE } from './storage.port';

@Global()
@Module({
  providers: [
    LocalDiskStorage,
    {
      provide: STORAGE_SERVICE,
      useExisting: LocalDiskStorage,
    },
  ],
  exports: [STORAGE_SERVICE, LocalDiskStorage],
})
export class StorageModule {}
