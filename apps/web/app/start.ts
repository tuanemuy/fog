import { createStart } from "@tanstack/react-start";
import { appServerErrorAdapter } from "@/presentation/appServerErrorAdapter";
import { cutAnswerMiddleware } from "@/presentation/cutAnswerMiddleware";

export const startInstance = createStart(() => ({
  serializationAdapters: [appServerErrorAdapter],
  functionMiddleware: [cutAnswerMiddleware],
}));
