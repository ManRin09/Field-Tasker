import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHello(): string {
    return 'What are you doing?, I dont now how do you find this';
  }
}
