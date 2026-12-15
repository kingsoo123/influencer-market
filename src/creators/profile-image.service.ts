import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { mkdir, readdir, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { Creator } from './entities/creator.entity';

const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

const MAX_FILE_SIZE = 5 * 1024 * 1024;

@Injectable()
export class ProfileImageService {
  private readonly uploadDir = join(process.cwd(), 'uploads', 'profile-images');

  async saveProfileImage(
    creator: Creator,
    file: Express.Multer.File,
  ): Promise<string> {
    if (!file) {
      throw new BadRequestException('Profile image file is required.');
    }

    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('Profile image must be 5MB or smaller.');
    }

    const extension = ALLOWED_MIME_TYPES.get(file.mimetype);
    if (!extension) {
      throw new BadRequestException(
        'Profile image must be a JPEG, PNG, or WebP file.',
      );
    }

    await mkdir(this.uploadDir, { recursive: true });
    await this.removeExistingImages(creator.id);

    const filename = `${creator.id}${extension}`;
    const filePath = join(this.uploadDir, filename);

    try {
      await writeFile(filePath, file.buffer);
    } catch {
      throw new InternalServerErrorException('Unable to save profile image.');
    }

    return `/uploads/profile-images/${filename}`;
  }

  private async removeExistingImages(creatorId: string) {
    try {
      const files = await readdir(this.uploadDir);
      await Promise.all(
        files
          .filter((file) => file.startsWith(`${creatorId}.`))
          .map((file) => unlink(join(this.uploadDir, file))),
      );
    } catch {
      // Directory may not exist yet.
    }
  }
}
