import React from 'react';
import { CircleAlert } from 'lucide-react';

export class ViewportErrorBoundary extends React.Component {
  state = { failed: false, error: null };
  static getDerivedStateFromError(error) { return { failed: true, error }; }
  componentDidCatch(error) { console.error('3Dビューポートの描画に失敗しました', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="viewport-error">
      <CircleAlert size={28} aria-hidden="true" />
      <p role="alert">3Dを表示できませんでした。{this.state.error?.message}</p>
      <button className="sharing-button" onClick={this.props.onContinue}>平面図で続ける</button>
    </div>;
  }
}
