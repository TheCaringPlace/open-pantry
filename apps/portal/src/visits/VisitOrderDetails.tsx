import type { Visit, VisitOrder } from "@thecaringplace/open-pantry-contracts";

export function orderAdministrationIndex({
  order,
  administrations,
}: Pick<Visit, "order" | "administrations">) {
  return administrations.reduce(
    (match, { serviceId }, index) => (serviceId === order?.serviceId ? index : match),
    -1,
  );
}

export function VisitOrderDetails({ order }: { order: VisitOrder }) {
  return (
    <div class="space-y-3 border-t border-slate-200 pt-3">
      <p class="font-semibold">Order details</p>
      <dl class="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt class="font-medium">Location</dt>
          <dd>{order.facilityName}</dd>
        </div>
        {order.form && (
          <div>
            <dt class="font-medium">Order form</dt>
            <dd>{order.form.name}</dd>
          </div>
        )}
        <div>
          <dt class="font-medium">Family size</dt>
          <dd>{order.familySize}</dd>
        </div>
        {order.customFieldSummary?.map(({ key, label, value }) => (
          <div key={key}>
            <dt class="font-medium">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {order.products.length > 0 && (
        <ul class="divide-y divide-slate-200 text-sm">
          {order.products.map((item) => (
            <li class="flex justify-between gap-4 py-2" key={item.productId}>
              <span>
                {item.name} <span class="text-slate-600">· {item.category}</span>
              </span>
              <span class="tabular-nums">{item.quantity}</span>
            </li>
          ))}
        </ul>
      )}
      {Boolean(order.writeIns?.length) && (
        <div>
          <p class="text-sm font-medium">Write-in items</p>
          <ul class="divide-y divide-slate-200 text-sm">
            {order.writeIns?.map((item, index) => (
              <li
                class="flex justify-between gap-4 py-2"
                key={`${item.category}-${item.name}-${index}`}
              >
                <span>
                  {item.name} <span class="text-slate-600">· {item.category}</span>
                </span>
                <span class="tabular-nums">{item.quantity}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {order.categoryNotes?.map(({ category, note }, index) => (
        <div key={`${category}-${index}`}>
          <p class="text-sm font-medium">{category} notes</p>
          <p class="whitespace-pre-wrap break-words text-sm">{note}</p>
        </div>
      ))}
      {order.notes && (
        <div>
          <p class="text-sm font-medium">Order and social service notes</p>
          <p class="whitespace-pre-wrap break-words text-sm">{order.notes}</p>
        </div>
      )}
    </div>
  );
}
