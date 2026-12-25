import { Injectable } from '@nestjs/common';
import bcrypt from 'bcrypt';
import type { PasswordHasherPort } from '../../domain/ports/password-hasher.port.js';

const BCRYPT_SALT_ROUNDS = 12;

@Injectable()
export class BcryptPasswordHasherAdapter implements PasswordHasherPort {
  async hash(plainPassword: string): Promise<string> {
    return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
  }
}
