import { ConflictException } from "@nestjs/common";
import { UniqueConstraintError } from "@sequelize/core";
import { HttpExceptionFilter } from "../../src/infrastructure/filters/http-exception.filter";
import { ErrorException } from "../../src/shared-kernel/errors/error-exception";

function makeHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const req = { method: "POST", url: "/test", requestId: "req-1" };
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => req,
    }),
  } as any;
  return { host, status, json };
}

function makeUniqueError(
  constraint?: string,
  fields: Record<string, unknown> = {},
) {
  const cause = Object.assign(new Error("duplicate key value"), {
    sql: "INSERT ...",
    ...(constraint ? { constraint } : {}),
  });
  return new UniqueConstraintError({ cause, fields });
}

describe("HttpExceptionFilter — duplicate handling", () => {
  const filter = new HttpExceptionFilter();

  it("maps a known constraint to 409 DUPLICATE_VALUE with a canonical field", () => {
    const { host, status, json } = makeHost();
    filter.catch(makeUniqueError("franchisee_mail_unique", { mail: "a@b.c" }), host);

    expect(status).toHaveBeenCalledWith(409);
    const body = json.mock.calls[0][0];
    expect(body.code).toBe("DUPLICATE_VALUE");
    expect(body.details).toEqual({
      fields: { email: "An account with this email already exists" },
    });
  });

  it("falls back to violated column names for unmapped constraints", () => {
    const { host, status, json } = makeHost();
    filter.catch(makeUniqueError("suppliers_code_unique_v2", { code: "S-1" }), host);

    expect(status).toHaveBeenCalledWith(409);
    const body = json.mock.calls[0][0];
    expect(body.code).toBe("DUPLICATE_VALUE");
    expect(body.details).toEqual({
      fields: { code: "This value already exists." },
    });
  });

  it("aliases the franchisee mail column to the canonical email field", () => {
    const { host, json } = makeHost();
    filter.catch(makeUniqueError(undefined, { mail: "a@b.c" }), host);

    expect(json.mock.calls[0][0].details).toEqual({
      fields: { email: "This value already exists." },
    });
  });

  it("uses a form-level fallback when no constraint or columns are known", () => {
    const { host, status, json } = makeHost();
    filter.catch(makeUniqueError(), host);

    expect(status).toHaveBeenCalledWith(409);
    expect(json.mock.calls[0][0].details).toEqual({
      fields: { form: ["This value already exists."] },
    });
  });

  it("resolves NestJS ConflictException to code CONFLICT (not BAD_REQUEST)", () => {
    const { host, status, json } = makeHost();
    filter.catch(new ConflictException("Item already assigned"), host);

    expect(status).toHaveBeenCalledWith(409);
    expect(json.mock.calls[0][0].code).toBe("CONFLICT");
  });

  it("passes ErrorException DUPLICATE_VALUE details through at 409", () => {
    const { host, status, json } = makeHost();
    filter.catch(
      new ErrorException("DUPLICATE_VALUE", {
        message: "An admin with this name already exists",
        details: { fields: { name: "An admin with this name already exists" } },
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(409);
    const body = json.mock.calls[0][0];
    expect(body.message).toBe("An admin with this name already exists");
    expect(body.details).toEqual({
      fields: { name: "An admin with this name already exists" },
    });
  });

  it("still strips details from 5xx responses", () => {
    const { host, status, json } = makeHost();
    filter.catch(
      new ErrorException("INTERNAL_SERVER_ERROR", {
        details: { fields: { form: ["leak"] } },
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(500);
    expect(json.mock.calls[0][0].details).toBeUndefined();
  });
});
