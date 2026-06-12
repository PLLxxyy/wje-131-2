import { Controller, Get } from '@nestjs/common';
import { ok } from '../utils/response';
import { UserService } from '../services/user.service';

@Controller('api/users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  async list() {
    return ok(await this.userService.findAll());
  }
}
