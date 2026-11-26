import { Component } from 'react';
import SEO from './SEO.jsx';

export default class RouteErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div role="alert" className="p-12 text-center space-y-4 text-slate-600">
      <SEO title="Không thể tải trang | DAT music center" noindex />
      <p>Không thể tải trang. Vui lòng kiểm tra kết nối rồi tải lại.</p>
      <button className="link-button" onClick={() => window.location.reload()}>Tải lại trang</button>
    </div>;
  }
}
