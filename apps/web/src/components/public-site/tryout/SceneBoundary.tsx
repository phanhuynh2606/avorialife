import { Component, type ReactNode } from "react";

/** Khung 3D hỏng hoặc không tải được thì báo chữ, phần còn lại của trang vẫn chạy. */
export class SceneBoundary extends Component<{ message: string; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p role="status">{this.props.message}</p> : this.props.children;
  }
}
