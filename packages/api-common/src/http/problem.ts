import type { FastifyReply } from "fastify";
import { problemDetailsSchema } from "@thecaringplace/open-pantry-contracts";

export function sendProblem(
  reply: FastifyReply,
  status: number,
  detail: string,
  title = defaultProblemTitle(status),
  errors?: Array<{ field: string; message: string }>,
): FastifyReply {
  const body = problemDetailsSchema.parse({
    status,
    title,
    detail,
    instance: reply.request.url,
    ...(errors?.length ? { errors } : {}),
  });
  return reply.code(status).type("application/problem+json").send(body);
}

function defaultProblemTitle(status: number): string {
  switch (status) {
    case 400:
      return "Bad Request";
    case 401:
      return "Unauthorized";
    case 403:
      return "Forbidden";
    case 404:
      return "Not Found";
    case 405:
      return "Method Not Allowed";
    case 409:
      return "Conflict";
    case 413:
      return "Content Too Large";
    case 415:
      return "Unsupported Media Type";
    case 422:
      return "Unprocessable Content";
    case 429:
      return "Too Many Requests";
    case 500:
      return "Internal Server Error";
    case 501:
      return "Not Implemented";
    case 502:
      return "Bad Gateway";
    case 503:
      return "Service Unavailable";
    case 504:
      return "Gateway Timeout";
    default:
      return status >= 500 ? "Internal Server Error" : "Request Failed";
  }
}
