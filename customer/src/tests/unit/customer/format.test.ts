import { ApiError } from "../../../api/client.ts";
import { describeError } from "../../../utils/format.ts";

describe("describeError", () => {
  it("explains what the server refused", () => {
    expect(describeError(new ApiError(409, "TABLE_ALREADY_BOOKED"))).toMatch(/just took that table/);
  });

  it("blames the connection when there was no answer at all", () => {
    expect(describeError(new TypeError("Failed to fetch"))).toMatch(/Check your connection/);
  });
});
