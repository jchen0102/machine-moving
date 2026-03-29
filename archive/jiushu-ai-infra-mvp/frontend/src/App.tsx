import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout, Menu } from 'antd';
import UserDashboard from './pages/UserDashboard';
import AdminDashboard from './pages/AdminDashboard';

export default function App(){
  const loc=useLocation();
  const selected = loc.pathname.startsWith('/admin') ? ['admin'] : ['user'];
  return <Layout className="min-h-screen">
    <Layout.Header className="bg-slate-900">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        <div className="text-white font-semibold">九数算法中心 · 在离线算力流转系统</div>
        <Menu mode="horizontal" theme="dark" selectedKeys={selected} items={[
          {key:'user', label:<Link to="/user">业务方</Link>},
          {key:'admin', label:<Link to="/admin">管理员</Link>},
        ]} />
      </div>
    </Layout.Header>
    <Layout.Content>
      <Routes>
        <Route path="/" element={<Navigate to="/user" replace />} />
        <Route path="/user" element={<UserDashboard />} />
        <Route path="/admin" element={<AdminDashboard />} />
      </Routes>
    </Layout.Content>
  </Layout>;
}
