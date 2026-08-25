import { Controller } from '../decorators/controller.js';
import { Delete, Get, Post, Put } from '../decorators/methods.js';
import { Body, Param, Query } from '../decorators/params.js';
import { UseGuards } from '../decorators/use-guards.js';
import { UseInterceptors } from '../decorators/use-interceptors.js';
import { createUserSchema, type CreateUserInput } from '../dto/create-user.schema.js';
import { AuthGuard } from '../guards/auth.guard.js';
import { LoggingInterceptor } from '../interceptors/logging.interceptor.js';
import { UsersService } from '../services/users.service.js';

@UseInterceptors(LoggingInterceptor)
@Controller('users')
export class UsersController {
  constructor(public readonly usersService: UsersService) {}

  @Get()
  findAll(@Query('limit') limit?: string) {
    return this.usersService.findAll(limit);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @UseGuards(AuthGuard)
  @Post()
  create(@Body(createUserSchema) dto: CreateUserInput) {
    return this.usersService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body(createUserSchema) dto: CreateUserInput) {
    return this.usersService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.usersService.remove(id);
  }
}
