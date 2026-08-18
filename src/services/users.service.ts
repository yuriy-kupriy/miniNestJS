import { Injectable } from '../decorators/injectable.js';
import type { CreateUserDto } from '../dto/create-user.dto.js';

interface UserRecord {
  id: string;
  email: string;
  name: string;
}

@Injectable()
export class UsersService {
  private readonly users = new Map<string, UserRecord>();
  private nextId = 1;

  findAll(limit?: string) {
    return { limit: limit ?? null, items: [...this.users.values()] };
  }

  findOne(id: string) {
    return this.users.get(id) ?? { id, found: false };
  }

  create(dto: CreateUserDto): UserRecord {
    const id = String(this.nextId++);
    const record: UserRecord = { id, email: dto.email, name: dto.name };
    this.users.set(id, record);
    return record;
  }

  update(id: string, dto: CreateUserDto): UserRecord {
    const record: UserRecord = { id, email: dto.email, name: dto.name };
    this.users.set(id, record);
    return record;
  }

  remove(id: string) {
    const deleted = this.users.delete(id);
    return { id, deleted };
  }
}
