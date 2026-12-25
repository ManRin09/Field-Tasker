import { Injectable } from '@nestjs/common';
import bcrypt from 'bcrypt';
import type { AuthPasswordHasherPort } from '../../domain/ports/password-hasher.port.js';

const BCRYPT_SALT_ROUNDS = 12;

@Injectable()
export class BcryptAuthPasswordHasherAdapter implements AuthPasswordHasherPort {
  async hash(plainText: string): Promise<string> {
    return bcrypt.hash(plainText, BCRYPT_SALT_ROUNDS);
  }

  async compare(plainText: string, passwordHash: string): Promise<boolean> {
    return bcrypt.compare(plainText, passwordHash);
  }
}
