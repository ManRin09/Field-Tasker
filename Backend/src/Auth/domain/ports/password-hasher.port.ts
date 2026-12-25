export const AUTH_PASSWORD_HASHER_PORT = Symbol('AUTH_PASSWORD_HASHER_PORT');

export interface AuthPasswordHasherPort {
  hash(plainText: string): Promise<string>;
  compare(plainText: string, passwordHash: string): Promise<boolean>;
}
