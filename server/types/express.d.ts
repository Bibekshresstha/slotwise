import type { HydratedDocument } from 'mongoose';
import type { BusinessDoc, UserDoc } from '../models/index.js';

declare global {
  namespace Express {
    interface Request {
      user?: HydratedDocument<UserDoc>;
      business?: HydratedDocument<BusinessDoc>;
    }
  }
}

export {};
