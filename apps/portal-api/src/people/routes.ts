import { requirePantryAuthContext } from "../auth/auth-context.js";
import { randomUUID } from "node:crypto";
import {
  findIncomeBand,
  peopleSearchQuerySchema,
  peopleSearchResponseSchema,
  personAssociationResponseSchema,
  personAssociationSchema,
  personCreateSchema,
  personListQuerySchema,
  personListResponseSchema,
  personSchema,
  personSelfUpdateSchema,
  personUpdateSchema,
  problemDetailsSchema,
  DEFAULT_PAGE_SIZE,
  type Person,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-auth";
import {
  accessPreHandler,
  authenticatedPreHandler,
  resourceAccessPreHandler,
} from "../auth/routes.js";
import {
  canManageFundraising,
  canManageOperations,
  canReadContent,
  canWriteContent,
} from "../auth/permissions.js";
import type { PermissionContext } from "../auth/permissions.js";
import type { SettingsStore } from "../settings/settings-store.js";
import { z } from "zod";
import {
  decodePaginationCursor,
  nextPaginationCursor,
  paginationSorting,
  type PaginationSorting,
} from "../shared/pagination-cursor.js";

const idParams = z.object({ id: z.string().min(1) });
const peopleSearchSorting: PaginationSorting = {
  sortBy: "name",
  sortDirection: "asc",
  sortType: "text",
};
const DONOR_PROFILE_FIELDS = new Set([
  "firstName",
  "middleName",
  "lastName",
  "birthday",
  "address1",
  "address2",
  "city",
  "region",
  "postalCode",
  "email",
  "phone",
  "alternatePhone",
  "roles",
]);
const personPatchBodyKeys = new WeakMap<object, Set<string>>();

function birthdayParts(birthday: string | null | undefined) {
  return birthday
    ? { birthdayMonth: Number(birthday.slice(5, 7)), birthdayDay: Number(birthday.slice(8, 10)) }
    : { birthdayMonth: null, birthdayDay: null };
}

function personForStorage(person: Person) {
  const { householdMembers: _householdMembers, ...storedPerson } = person;
  return storedPerson;
}

export function registerPeopleRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
): void {
  const authorizeCreate = accessPreHandler(auth, persistence, settings, [
    "writeContent",
    "manageOperations",
    "manageFundraising",
  ]);
  const authorizeDelete = accessPreHandler(auth, persistence, settings, [
    "writeContent",
    "manageOperations",
  ]);
  const authorizeRead = accessPreHandler(auth, persistence, settings, [
    "readContent",
    "manageOperations",
    "manageFundraising",
  ]);
  const authenticate = authenticatedPreHandler(auth, persistence, settings);
  const authorizeUsers = accessPreHandler(auth, persistence, settings, "manageUsers");

  app.post(
    "/people",
    {
      schema: {
        tags: ["people"],
        body: personCreateSchema,
        response: { 201: personSchema },
      },
      preHandler: authorizeCreate,
    },
    async (request, reply) => {
      const actorId = requirePantryAuthContext(request).user.id;
      const now = new Date().toISOString();
      const { householdMembers, ...input } = request.body;
      if (input.roles.includes("volunteer") && !canManageOperations(request.pantryAuthContext)) {
        return sendProblem(reply, 403, "Operations access is required to manage volunteer roles.");
      }
      if (
        input.roles.includes("client") &&
        !canWriteContent(request.pantryAuthContext) &&
        !canManageOperations(request.pantryAuthContext)
      ) {
        return sendProblem(reply, 403, "Content access is required to manage client roles.");
      }
      if (
        input.roles.includes("donor") &&
        !canManageFundraising(request.pantryAuthContext) &&
        !canManageOperations(request.pantryAuthContext)
      ) {
        return sendProblem(reply, 403, "Fundraising access is required to manage donor roles.");
      }

      const incomeBandSettings = await settings.readIncomeBands();
      const income = input.income ?? [];
      const expense = input.expense ?? [];
      const incomeTotal = income.reduce((sum, item) => sum + item.amount, 0);
      const expenseTotal = expense.reduce((sum, item) => sum + item.amount, 0);
      const person = personSchema.parse({
        ...input,
        incomeTotal,
        expenseTotal,
        incomeBand: findIncomeBand(
          incomeTotal,
          householdMembers.filter(({ active }) => active).length + 1,
          incomeBandSettings,
        ),
        ...birthdayParts(input.birthday),
        id: randomUUID(),
        userId: null,
        createdBy: actorId,
        createdAt: now,
        updatedBy: actorId,
        updatedAt: now,
      });
      const row = await persistence.peopleRepository.create(
        personForStorage({ ...person, householdMembers: [] }),
        person.id,
        householdMembers,
        actorId,
        now,
      );

      return reply.code(201).send(await loadPerson(persistence, row));
    },
  );

  app.get(
    "/people",
    {
      schema: {
        tags: ["people"],
        querystring: personListQuerySchema,
        response: { 200: personListResponseSchema },
      },
      preHandler: authorizeRead,
    },
    async (request, reply) => {
      const { cursor: encodedCursor, role, search } = request.query;
      const sorting = paginationSorting(request.query, {
        sortBy: "updatedAt",
        sortDirection: "desc",
        sortType: "text",
      });
      const decodedCursor = encodedCursor ? decodePaginationCursor(encodedCursor, sorting) : null;
      if (encodedCursor && !decodedCursor) {
        return sendProblem(reply, 400, "The people cursor is invalid.");
      }
      const pageSize = request.query.pageSize ?? DEFAULT_PAGE_SIZE;
      let visibleRoles: Person["roles"][number][] | null;
      if (canManageOperations(request.pantryAuthContext)) {
        visibleRoles = role ? [role] : null;
      } else {
        visibleRoles = [
          ...(canReadContent(request.pantryAuthContext) ? ["client" as const] : []),
          ...(canManageFundraising(request.pantryAuthContext) ? ["donor" as const] : []),
        ];
      }
      const rows = await persistence.peopleRepository.list({
        cursor: decodedCursor,
        pageSize,
        role,
        visibleRoles,
        search,
        filters: request.query.filters,
        ...sorting,
      });
      const items = await Promise.all(
        rows.slice(0, pageSize).map((row) => loadVisiblePerson(persistence, row, request)),
      );
      const nextCursor = nextPaginationCursor(rows, pageSize, sorting);
      return {
        items,
        ...(nextCursor ? { cursor: nextCursor } : {}),
      };
    },
  );

  app.get(
    "/people/:id",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 200: personSchema, 404: problemDetailsSchema },
      },
      preHandler: resourceAccessPreHandler(auth, persistence, settings, "person"),
    },
    async (request, reply) => {
      const person = await getPersonById(
        persistence,
        request.params.id,
        canManageOperations(request.pantryAuthContext),
        canReadContent(request.pantryAuthContext),
        canManageFundraising(request.pantryAuthContext),
      );
      return person
        ? loadVisiblePerson(persistence, person, request)
        : sendProblem(reply, 404, "The requested person was not found.");
    },
  );

  app.patch(
    "/people/:id",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        body: personUpdateSchema,
        response: {
          200: personSchema,
          400: problemDetailsSchema,
          409: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      async preValidation(request) {
        personPatchBodyKeys.set(request, new Set(Object.keys(request.body)));
      },
      preHandler: authorizeCreate,
    },
    async (request, reply) => {
      const providedBodyKeys = personPatchBodyKeys.get(request);
      if (providedBodyKeys) {
        for (const key of Object.keys(request.body)) {
          if (!providedBodyKeys.has(key)) {
            Reflect.deleteProperty(request.body, key);
          }
        }
      }

      const current = await persistence.peopleRepository.getById(request.params.id);
      if (!current) {
        return sendProblem(reply, 404, "The requested person was not found.");
      }

      const canAccessCurrent =
        canManageOperations(request.pantryAuthContext) ||
        (canReadContent(request.pantryAuthContext) && current.roles.includes("client")) ||
        (canManageFundraising(request.pantryAuthContext) && current.roles.includes("donor"));
      if (!canAccessCurrent) {
        return sendProblem(reply, 404, "The requested person was not found.");
      }

      const currentMembers = await persistence.peopleRepository.getHouseholdMembers(current.id);
      const validated = personCreateSchema.safeParse({
        ...normalizePersonRow({ ...current, householdMembers: currentMembers }),
        ...request.body,
      });
      if (!validated.success) {
        return sendProblem(
          reply,
          400,
          validated.error.issues[0]?.message ?? "The person's participation roles are incomplete.",
        );
      }

      const nextRoles = validated.data.roles;
      const changedRoles = new Set([...current.roles, ...nextRoles]);
      for (const role of changedRoles) {
        if (current.roles.includes(role) === nextRoles.includes(role)) {
          continue;
        }
        if (role === "volunteer" && !canManageOperations(request.pantryAuthContext)) {
          return sendProblem(
            reply,
            403,
            "Operations access is required to manage volunteer roles.",
          );
        }
        if (
          role === "client" &&
          !canWriteContent(request.pantryAuthContext) &&
          !canManageOperations(request.pantryAuthContext)
        ) {
          return sendProblem(reply, 403, "Content access is required to manage client roles.");
        }
        if (
          role === "donor" &&
          !canManageFundraising(request.pantryAuthContext) &&
          !canManageOperations(request.pantryAuthContext)
        ) {
          return sendProblem(reply, 403, "Fundraising access is required to manage donor roles.");
        }
      }
      if (
        canManageFundraising(request.pantryAuthContext) &&
        !canWriteContent(request.pantryAuthContext) &&
        !canManageOperations(request.pantryAuthContext) &&
        Object.keys(request.body).some((key) => !DONOR_PROFILE_FIELDS.has(key))
      ) {
        return sendProblem(reply, 403, "Fundraising access can only update donor profile details.");
      }
      if (
        request.body.roles !== undefined &&
        (current.roles.includes("volunteer") || nextRoles.includes("volunteer")) &&
        !canManageOperations(request.pantryAuthContext)
      ) {
        return sendProblem(reply, 403, "Operations access is required to manage volunteer roles.");
      }
      if (current.roles.includes("client") && !nextRoles.includes("client")) {
        const visit = await persistence.visitRepository.existsForClient(current.id);
        if (visit) {
          return sendProblem(reply, 409, "The client role cannot be removed while visits exist.");
        }
      }
      if (current.roles.includes("volunteer") && !nextRoles.includes("volunteer")) {
        const timeEntry = await persistence.timeEntryRepository.existsForPerson(current.id);
        if (timeEntry) {
          return sendProblem(
            reply,
            409,
            "The volunteer role cannot be removed while time entries exist.",
          );
        }
        if (current.userId) {
          return sendProblem(
            reply,
            409,
            "The volunteer role cannot be removed while an account is associated with this person.",
          );
        }
      }
      if (current.roles.includes("donor") && !nextRoles.includes("donor")) {
        const donation = await persistence.donationRepository.existsForPerson(current.id);
        if (donation) {
          return sendProblem(reply, 409, "The donor role cannot be removed while donations exist.");
        }
      }

      const actorId = requirePantryAuthContext(request).user.id;
      const now = new Date().toISOString();
      const merged = validated.data;
      const income = merged.income ?? [];
      const expense = merged.expense ?? [];
      const incomeTotal = income.reduce((sum, item) => sum + item.amount, 0);
      const expenseTotal = expense.reduce((sum, item) => sum + item.amount, 0);
      const incomeBandSettings = await settings.readIncomeBands();
      const { householdMembers, ...personPatch } = request.body;
      const patch = {
        ...personPatch,
        ...(request.body.birthday === undefined ? {} : birthdayParts(request.body.birthday)),
        ...(request.body.income === undefined ? {} : { income: request.body.income }),
        ...(request.body.expense === undefined ? {} : { expense: request.body.expense }),
        ...(request.body.customFields === undefined
          ? {}
          : { customFields: request.body.customFields }),
        ...(request.body.income === undefined && householdMembers === undefined
          ? {}
          : {
              incomeTotal,
              incomeBand: findIncomeBand(
                incomeTotal,
                merged.householdMembers.filter(({ active }) => active).length + 1,
                incomeBandSettings,
              ),
            }),
        ...(request.body.expense === undefined ? {} : { expenseTotal }),
        updatedBy: actorId,
        updatedAt: now,
      };
      const updated = await persistence.peopleRepository.update(
        request.params.id,
        patch,
        householdMembers,
        actorId,
        now,
      );
      return loadVisiblePerson(persistence, updated, request);
    },
  );

  app.delete(
    "/people/:id",
    {
      schema: {
        tags: ["people"],
        params: idParams,
        response: { 204: z.null(), 404: problemDetailsSchema },
      },
      preHandler: authorizeDelete,
    },
    async (request, reply) => {
      if (!canManageOperations(request.pantryAuthContext)) {
        const person = await persistence.peopleRepository.getClientById(request.params.id);
        if (!person) {
          return sendProblem(reply, 404, "The requested person was not found.");
        }
      }
      const result = await persistence.peopleRepository.delete(request.params.id);
      return Number(result.numDeletedRows)
        ? reply.code(204).send(null)
        : sendProblem(reply, 404, "The requested person was not found.");
    },
  );

  app.get(
    "/people/search",
    {
      schema: {
        tags: ["people"],
        querystring: peopleSearchQuerySchema,
        response: { 200: peopleSearchResponseSchema, 400: problemDetailsSchema },
      },
      preHandler: accessPreHandler(auth, persistence, settings, [
        "readContent",
        "manageOperations",
        "manageFundraising",
      ]),
    },
    async (request, reply) => {
      const { search, type, cursor: cursorToken, pageSize = 20 } = request.query;
      const cursor = cursorToken ? decodePaginationCursor(cursorToken, peopleSearchSorting) : null;
      if (cursorToken && (!cursor || type === undefined)) {
        return sendProblem(reply, 400, "The people search cursor is invalid.");
      }
      const visibleRoles = canManageOperations(request.pantryAuthContext)
        ? null
        : [
            ...(canReadContent(request.pantryAuthContext) ? ["client" as const] : []),
            ...(canManageFundraising(request.pantryAuthContext) ? ["donor" as const] : []),
          ];
      // A type filter must narrow the roles the caller can already search. A donor
      // with a client role should not appear in client search for fundraising-only users.
      const roles =
        type && visibleRoles !== null ? visibleRoles.filter((role) => role === type) : visibleRoles;
      const rows = await persistence.peopleRepository.listSearch({
        terms: search.split(/\s+/),
        visibleRoles: roles,
        type,
        includeOrderClientDetails: type === "client" && canWriteContent(request.pantryAuthContext),
        cursor,
        limit: pageSize,
      });
      const next = type && nextPaginationCursor(rows, pageSize, peopleSearchSorting);
      const fundraisingOnly =
        !canManageOperations(request.pantryAuthContext) &&
        !canReadContent(request.pantryAuthContext);
      return {
        people: rows
          .slice(0, pageSize)
          .map(
            ({
              sortValue: _sortValue,
              roles: personRoles,
              familySize,
              facilityId,
              legacyId,
              ...person
            }) => ({
              ...person,
              roles: fundraisingOnly ? ["donor" as const] : personRoles,
              ...(familySize !== undefined && familySize !== null
                ? {
                    client: {
                      familySize,
                      facilityId: facilityId ?? null,
                      legacyId: legacyId ?? null,
                    },
                  }
                : {}),
            }),
          ),
        hasMore: rows.length > pageSize,
        ...(next ? { cursor: next } : {}),
      };
    },
  );

  app.get(
    "/me/person",
    {
      schema: { tags: ["people"], response: { 200: personAssociationResponseSchema } },
      preHandler: authenticate,
    },
    async (request) => {
      const person = await persistence.peopleRepository.getByUser(
        requirePantryAuthContext(request).user.id,
        true,
      );
      return { person: person ? await loadPerson(persistence, person) : null };
    },
  );

  app.patch(
    "/me/person",
    {
      schema: {
        tags: ["people"],
        body: personSelfUpdateSchema,
        response: { 200: personAssociationResponseSchema, 404: problemDetailsSchema },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const actorId = requirePantryAuthContext(request).user.id;
      const patch = {
        ...request.body,
        ...(request.body.birthday === undefined ? {} : birthdayParts(request.body.birthday)),
        ...(request.body.income === undefined ? {} : { income: request.body.income }),
        ...(request.body.expense === undefined ? {} : { expense: request.body.expense }),
        ...(request.body.customFields === undefined
          ? {}
          : { customFields: request.body.customFields }),
        updatedBy: actorId,
        updatedAt: new Date().toISOString(),
      };
      const person = await persistence.peopleRepository.updateSelfVolunteer(actorId, patch);
      return person
        ? { person: await loadPerson(persistence, person) }
        : sendProblem(reply, 404, "Your account is not associated with a volunteer person.");
    },
  );

  app.get(
    "/users/:id/person",
    {
      schema: {
        tags: ["users", "people"],
        params: idParams,
        response: { 200: personAssociationResponseSchema },
      },
      preHandler: authorizeUsers,
    },
    async (request) => {
      if (!canManageOperations(request.pantryAuthContext)) {
        return { person: null };
      }
      const person = await persistence.peopleRepository.getByUser(request.params.id, true);
      return { person: person ? await loadPerson(persistence, person) : null };
    },
  );

  app.put(
    "/users/:id/person",
    {
      schema: {
        tags: ["users", "people"],
        params: idParams,
        body: personAssociationSchema,
        response: {
          200: personAssociationResponseSchema,
          404: problemDetailsSchema,
          409: problemDetailsSchema,
        },
      },
      preHandler: authorizeUsers,
    },
    async (request, reply) => {
      if (!canManageOperations(request.pantryAuthContext)) {
        return sendProblem(
          reply,
          403,
          "Operations access is required to manage person associations.",
        );
      }
      const { id: userId } = request.params;
      const { personId } = request.body;
      const actorId = requirePantryAuthContext(request).user.id;
      const linked = await persistence.peopleRepository.associateUser(
        userId,
        personId,
        actorId,
        new Date().toISOString(),
      );
      if ("error" in linked) {
        return sendProblem(
          reply,
          linked.error === "linked" ? 409 : 404,
          linked.error === "linked"
            ? "That person is already associated with another user."
            : "The user or volunteer person was not found.",
        );
      }
      return "person" in linked && linked.person
        ? { person: await loadPerson(persistence, linked.person) }
        : linked;
    },
  );
}

async function loadPerson(persistence: Persistence, row: { id: string }) {
  const householdMembers = await persistence.peopleRepository.getHouseholdMembers(row.id);
  return personSchema.parse(normalizePersonRow({ ...row, householdMembers }));
}

async function loadVisiblePerson(
  persistence: Persistence,
  row: { id: string },
  request: {
    pantryAuthContext: PermissionContext | null;
  },
) {
  const person = await loadPerson(persistence, row);
  if (
    canManageOperations(request.pantryAuthContext) ||
    canReadContent(request.pantryAuthContext) ||
    !canManageFundraising(request.pantryAuthContext)
  ) {
    return person;
  }

  return personSchema.parse({
    id: person.id,
    createdBy: person.createdBy,
    createdAt: person.createdAt,
    updatedBy: person.updatedBy,
    updatedAt: person.updatedAt,
    firstName: person.firstName,
    middleName: person.middleName,
    lastName: person.lastName,
    birthday: person.birthday,
    address1: person.address1,
    address2: person.address2,
    city: person.city,
    region: person.region,
    postalCode: person.postalCode,
    email: person.email,
    phone: person.phone,
    alternatePhone: person.alternatePhone,
    roles: person.roles.filter((role) => role === "donor"),
  });
}

export async function getPersonById(
  persistence: Persistence,
  id: string,
  canManageOperationsAccess: boolean,
  canReadContentPermission = false,
  canManageFundraisingAccess = false,
) {
  const visibleRoles = canManageOperationsAccess
    ? null
    : [
        ...(canReadContentPermission ? ["client" as const] : []),
        ...(canManageFundraisingAccess ? ["donor" as const] : []),
      ];
  const person = await persistence.peopleRepository.getById(id, visibleRoles);
  return person ? loadPerson(persistence, person) : undefined;
}

function normalizePersonRow(
  row: Record<string, unknown> & { householdMembers: Array<Record<string, unknown>> },
) {
  return {
    ...row,
    incomeTotal: Number(row.incomeTotal),
    expenseTotal: Number(row.expenseTotal),
    createdAt: toISOString(row.createdAt),
    updatedAt: toISOString(row.updatedAt),
    householdMembers: row.householdMembers.map((member) => ({
      ...member,
      createdAt: toISOString(member.createdAt),
      updatedAt: toISOString(member.updatedAt),
    })),
  };
}

function toISOString(value: unknown): string | null {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    return new Date(value).toISOString();
  }
  return null;
}
