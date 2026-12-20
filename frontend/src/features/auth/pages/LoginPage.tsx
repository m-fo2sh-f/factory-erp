import { Lock, LogIn } from 'lucide-react'
import { AlertBanner } from '../../../shared/components/AlertBanner'
import { TextInputField } from '../../../shared/components/FormField'
import { PasswordField } from '../../../shared/components/PasswordField'
import { FactorySelector } from '../components/FactorySelector'
import { useLoginForm } from '../hooks/useLoginForm'

export function LoginPage() {
  const {
    factories,
    isConnectionError,
    factoryKey,
    selectFactory,
    username,
    setUsername,
    password,
    setPassword,
    errorMessage,
    isSubmitting,
    handleSubmit,
  } = useLoginForm()

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F7F5] px-4 py-8">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#1E3A5F] text-white">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">تسجيل الدخول للنظام</h1>
          <p className="mt-1 text-sm text-slate-600">
            اختر المصنع ثم أدخل اسم المستخدم وكلمة المرور
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <FactorySelector
            factories={factories}
            selected={factoryKey}
            onSelect={selectFactory}
          />

          {isConnectionError ? (
            <AlertBanner
              variant="info"
              message="لا يمكن الوصول حالياً إلى الكمبيوتر الرئيسي للمصنع، تأكد من تشغيل البرنامج واتصالك بنفس شبكة الواي فاي."
            />
          ) : null}

          {errorMessage ? <AlertBanner variant="error" message={errorMessage} /> : null}

          <TextInputField
            id="username"
            label="اسم المستخدم"
            value={username}
            onChange={setUsername}
            dir="auto"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="أدخل اسم المستخدم"
          />

          <PasswordField
            id="password"
            label="كلمة المرور"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            placeholder="أدخل كلمة المرور"
          />

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#162D4A] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            <span>{isSubmitting ? 'جاري الدخول...' : 'دخول للنظام'}</span>
          </button>
        </form>
      </div>
    </div>
  )
}
