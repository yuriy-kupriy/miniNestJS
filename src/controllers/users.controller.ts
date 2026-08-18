import { Controller } from '../decorators/controller.js';
import { Delete, Get, Post, Put } from '../decorators/methods.js';
import { Body, Param, Query } from '../decorators/params.js';
import { CreateUserDto } from '../dto/create-user.dto.js';
import { UsersService } from '../services/users.service.js';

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

  @Post()
  create(@Body() dto: CreateUserDto) {
    return { ...this.usersService.create(dto), isDtoInstance: dto instanceof CreateUserDto };
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: CreateUserDto) {
    return this.usersService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.usersService.remove(id);
  }
}
