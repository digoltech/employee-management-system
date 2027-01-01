import AppToaster from '../components/ui/AppToaster';
import AppRouter from '../routes/router';

const Layout = () => {
  return (
    <>
      <main>
        <AppRouter />
      </main>
      <AppToaster />
    </>
  );
};

export default Layout;
