import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

const PRO_PLAN_ID = "2dfe1809-88cd-44b3-804a-939ec6b00348";

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        {
          success: false,
          message: "يجب تسجيل الدخول أولاً.",
        },
        { status: 401 }
      );
    }

    const token = authorization.slice(7).trim();

    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        {
          success: false,
          message: "تعذر التحقق من هوية المستخدم.",
        },
        { status: 401 }
      );
    }

    const { data: subscription, error: subscriptionError } =
      await supabaseAdmin
        .from("subscriptions")
        .select("*")
        .eq("user_id", user.id)
        .single();

    if (subscriptionError || !subscription) {
      return NextResponse.json(
        {
          success: false,
          message: "لم يتم العثور على الاشتراك.",
        },
        { status: 404 }
      );
    }

    if (
      subscription.plan_id !== PRO_PLAN_ID ||
      subscription.status !== "active"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "لا يوجد اشتراك احترافي نشط.",
        },
        { status: 400 }
      );
    }

    if (!subscription.current_period_end) {
      return NextResponse.json(
        {
          success: false,
          message: "هذا الاشتراك دائم ولا يتطلب إلغاء التجديد.",
        },
        { status: 403 }
      );
    }

    const periodEnd = new Date(
      subscription.current_period_end
    ).getTime();

    if (!Number.isFinite(periodEnd) || periodEnd <= Date.now()) {
      return NextResponse.json(
        {
          success: false,
          message: "انتهت فترة الاشتراك أو أن تاريخها غير صالح.",
        },
        { status: 400 }
      );
    }

    if (subscription.cancel_at_period_end) {
      return NextResponse.json({
        success: true,
        message: "تم تسجيل طلب إلغاء التجديد مسبقاً.",
        currentPeriodEnd: subscription.current_period_end,
      });
    }

    const { data: updated, error: updateError } =
      await supabaseAdmin
        .from("subscriptions")
        .update({
          cancel_at_period_end: true,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id)
        .eq("plan_id", PRO_PLAN_ID)
        .eq("status", "active")
        .eq("current_period_end", subscription.current_period_end)
        .gt("current_period_end", new Date().toISOString())
        .select("current_period_end")
        .single();

    if (updateError || !updated) {
      throw new Error("Subscription cancellation failed.");
    }

    return NextResponse.json({
      success: true,
      message: "تم تسجيل طلب إلغاء التجديد التلقائي.",
      currentPeriodEnd: updated.current_period_end,
    });
  } catch (error) {
    console.error("Subscription cancellation failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "تعذر تسجيل طلب الإلغاء. يرجى المحاولة لاحقاً.",
      },
      { status: 500 }
    );
  }
}