import type { AiOperationGateway } from "@repo/core/application/ai/gateway";
import {
  callDurableObject,
  type DurableObjectBindings,
  userDataStub,
} from "./doStubs";
import type { UserDataDurableObject } from "./userDataDurableObject";

export function createAiOperationGateway(
  bindings: DurableObjectBindings,
): AiOperationGateway {
  return {
    executeAiOperation(userId, input) {
      const stub = userDataStub(
        bindings.USER_DATA,
        userId,
      ) as unknown as UserDataDurableObject;
      return callDurableObject(() => stub.executeAiOperation(input));
    },
  };
}
