import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Composer } from "./composer";

describe("<Composer />", () => {
  it("sends on Enter, keeps Shift+Enter for new lines, and clears the input", async () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);
    const input = screen.getByRole("textbox", { name: "Message" });

    await userEvent.type(input, "Line one{Shift>}{Enter}{/Shift}line two");
    expect(onSend).not.toHaveBeenCalled();

    await userEvent.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith({ body: "Line one\nline two", file: null });
    expect(input).toHaveValue("");
  });

  it("doesn't send empty messages", async () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Message" }), "   {Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  });

  it("reports typing activity", async () => {
    const onTyping = vi.fn();
    render(<Composer onSend={() => {}} onTyping={onTyping} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Message" }), "hi");
    expect(onTyping).toHaveBeenCalled();
  });

  it("attaches a valid photo and rejects an oversized one", async () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);
    const fileInput = screen.getByTestId("file-input");

    const huge = new File([new Uint8Array(6 * 1024 * 1024)], "big.png", { type: "image/png" });
    await userEvent.upload(fileInput, huge);
    expect(screen.queryByAltText("Photo to send")).not.toBeInTheDocument();

    const ok = new File(["x"], "cat.jpg", { type: "image/jpeg" });
    await userEvent.upload(fileInput, ok);
    expect(screen.getByAltText("Photo to send")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(onSend).toHaveBeenCalledWith({ body: "", file: ok });
  });

  it("is disabled when the conversation is blocked", () => {
    render(<Composer onSend={() => {}} disabled />);
    expect(screen.getByRole("textbox", { name: "Message" })).toBeDisabled();
  });
});
