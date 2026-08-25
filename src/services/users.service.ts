import { getRequestId } from '../context/request-context.js';
import { Injectable } from '../decorators/injectable.js';
import { NotFoundError } from '../errors/not-found.error.js';
import type { CreateUserInput } from '../dto/create-user.schema.js';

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

  findOne(id: string): UserRecord {
    const requestId = getRequestId();
    console.log(`[${requestId}] looking up user ${id}`);

    const record = this.users.get(id);
    if (!record) {
      throw new NotFoundError(`User "${id}" not found`);
    }
    return record;
  }

  create(dto: CreateUserInput): UserRecord {
    const requestId = getRequestId();
    console.log(`[${requestId}] creating user ${dto.email}`);

    const id = String(this.nextId++);
    const record: UserRecord = { id, email: dto.email, name: dto.name };
    this.users.set(id, record);
    return record;
  }

  update(id: string, dto: CreateUserInput): UserRecord {
    const record: UserRecord = { id, email: dto.email, name: dto.name };
    this.users.set(id, record);
    return record;
  }

  remove(id: string) {
    const deleted = this.users.delete(id);
    return { id, deleted };
  }
}
