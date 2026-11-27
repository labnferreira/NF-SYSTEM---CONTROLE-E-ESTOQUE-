declare module "jsr:@hono/hono*" {
  export type Context = any;
  export type Handler = (c: any, next?: any) => any;
  export class Hono<E = any, S = any, B = any> {
    use(...args: any[]): any;
    get(path: string | any, ...handlers: (Handler | any)[]): any;
    post(path: string | any, ...handlers: (Handler | any)[]): any;
    put(path: string | any, ...handlers: (Handler | any)[]): any;
    delete(path: string | any, ...handlers: (Handler | any)[]): any;
    patch(path: string | any, ...handlers: (Handler | any)[]): any;
    options(path: string | any, ...handlers: (Handler | any)[]): any;
    all(path: string | any, ...handlers: (Handler | any)[]): any;
    route(...args: any[]): any;
    fetch: any;
    [key: string]: any;
  }
  export const cors: (options?: any) => any;
  export const logger: (fn?: any) => any;
  export default Hono;
}

declare module "jsr:@hono/hono@4.12.27" {
  export class Hono<E = any, S = any, B = any> {
    use(...args: any[]): any;
    get(path: string | any, ...handlers: any[]): any;
    post(path: string | any, ...handlers: any[]): any;
    put(path: string | any, ...handlers: any[]): any;
    delete(path: string | any, ...handlers: any[]): any;
    patch(path: string | any, ...handlers: any[]): any;
    options(path: string | any, ...handlers: any[]): any;
    all(path: string | any, ...handlers: any[]): any;
    route(...args: any[]): any;
    fetch: any;
    [key: string]: any;
  }
  export default Hono;
}

declare module "jsr:@hono/hono@4.12.27/cors" {
  export const cors: (options?: any) => any;
}

declare module "jsr:@hono/hono@4.12.27/logger" {
  export const logger: (fn?: any) => any;
}

declare module "jsr:@supabase/supabase-js*" {
  export * from "@supabase/supabase-js";
}

declare module "npm:web-push*" {
  const webpush: any;
  export default webpush;
}


declare const Deno: {
  env: {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
    delete(key: string): void;
    toObject(): Record<string, string>;
    has(key: string): boolean;
    [key: string]: any;
  };
  serve: (optionsOrHandler: any, handler?: any) => any;
  errors?: Record<string, any>;
  readFile?: (path: string | URL, options?: any) => Promise<Uint8Array>;
  readTextFile?: (path: string | URL, options?: any) => Promise<string>;
  writeFile?: (path: string | URL, data: Uint8Array | ReadableStream<Uint8Array>, options?: any) => Promise<void>;
  writeTextFile?: (path: string | URL, data: string, options?: any) => Promise<void>;
  [key: string]: any;
};

