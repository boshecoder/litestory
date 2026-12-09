export interface LuaModule {
  id: string;
  source: string;
}

export interface LuaHost {
  readonly available: boolean;
  mount(module: LuaModule): void;
}

export function createLuaHost(): LuaHost {
  return {
    available: false,
    mount(module) {
      throw new Error(
        `Lua module "${module.id}" cannot be mounted: the Lua host is a placeholder and is not wired yet`,
      );
    },
  };
}
