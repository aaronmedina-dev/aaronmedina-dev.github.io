---
title: "System Design: Scalable E-commerce Platform on AWS"
date: 2026-12-02
description: "A solutions architecture walkthrough: a PHP storefront on AWS built for steady traffic most of the year and several times that during sales, with the scaling plan, the pipelines and what it costs."
tags: ["AWS", "Architecture", "E-commerce", "Terraform"]
readTime: "11 min read"
image: "/blog/images/ecommerce-aws-architecture-hero.svg"
imageAlt: "Layered e-commerce architecture: edge, cache, application and data tiers across two availability zones"
---

An online store has an awkward traffic shape. For most of the year it is a quiet, predictable workload. Then a sale starts, traffic multiplies several times over within hours, and it stays there for weeks. Build for the quiet months and the site falls over on the one day it matters. Build for the peak and you pay for idle servers all year.

This post walks through an architecture I designed a few years ago for exactly that problem: a PHP e-commerce platform on AWS, sized for the ordinary day, with a written plan for the extraordinary one. It starts with the thinking: the challenge as it was given, the questions I asked, the answers that came back and the assumptions I made. Then the design itself, how it scales, how it deploys and what it costs to run.

## From Before AI Assistance Was Mainstream

I designed this a few years back, when AI assistance was not yet a mainstream part of engineering work, and I did it without any. Every box in this diagram is a decision I made by hand and had to be able to defend: reading instance specifications, working through the pricing calculator line by line, and thinking about what breaks first.

That timing matters more than it might seem. Back then, a design exercise like this was a fair measure of how an engineer thinks, because the diagram, the sizing and the cost model could only have come from the person presenting them. Today an agent can produce a polished version of all three in an afternoon, which makes architecture skill much harder to gauge from the finished artefact alone.

What still shows it is everything around the diagram: the questions asked first, the assumptions written down, the trade-offs chosen, and whether the author can defend the numbers. So I am publishing this as it was, including the parts I would do differently now.

## The Thinking Process

The diagram is only where the thinking ended up. This is how I got there, in the order it happened.

![The thinking process in five steps: the challenge, my questions, the answers, my assumptions, the design](/blog/images/ecommerce-aws-thinking-process.svg)

### 1. The challenge

It began as a design challenge, and a deliberately open one. In summary:

> Design an architecture for running an e-commerce site. It has at least a PHP web application and a MySQL database, and a regular load of around a thousand requests a minute. Use any architecture and any cloud you like. Include a plan for deployment. Present it as a simple diagram. Nothing needs to be built.

It came with one line I liked: there is no right way, so show your way.

That is a small brief with large gaps. It says what the system is, but nothing about money, geography or how the load behaves. Each of those changes the design, so starting to draw at this point would have meant guessing three times.

### 2. My questions

I asked three things before drawing a single box.

| My question | Why it matters |
|---|---|
| Are there any resource or budget constraints? | It decides between managed services and running things yourself, and how much headroom you can afford to keep warm |
| Is the store limited to Australia, or is it global? | One country means one region and a simpler design. Global customers mean replication, latency routing and a much harder data problem |
| What do the traffic spikes look like? | A ten-minute burst and a three-week sale need different answers. One is absorbed by caches, the other needs real capacity |

### 3. The answers

What came back, in short:

> - **Budget:** no specific figure. Give an estimate of the monthly cost of whatever you choose.
> - **Region:** your call. State your assumptions, and explain how local or global shaped the design.
> - **Spikes:** in sale periods, traffic can jump to four or five times the baseline within a very short time, and stay there for weeks. Show how the architecture handles that.

The third answer changed the problem. A thousand requests a minute is a modest workload that almost any sensible design can serve. Five times that, arriving fast and lasting for weeks, is a different system: it needs real capacity that can be added and removed on purpose, not a cache absorbing a brief burst.

The first answer changed the deliverable. With no budget to design down to, the cost estimate stopped being a constraint and became part of the answer.

### 4. My assumptions

The answers still left room, and an architecture without stated assumptions cannot be reviewed. So I wrote mine down:

1. It is an Australian e-commerce site
2. There are no budget constraints
3. There is no conflict with existing or legacy infrastructure
4. There are no staffing or skills shortages on the operations side
5. It is a self-managed solution, not a hosted commerce platform
6. There is no data or system to migrate
7. Operations and other processes are not yet defined

Each one closes off a branch of the design. Assumption 1 removes multi-region. Assumptions 3 and 6 make it a clean build. Assumption 5 means I own the scaling, the patching and the pipelines, which is why so much of this post is about them.

### 5. From answers to design

With that settled, each input pointed at a decision.

| What I knew | What it led to |
|---|---|
| Any cloud, PHP and MySQL | AWS, with Magento as the PHP platform and Aurora MySQL as the database |
| Australian customers only | One Australian region across two availability zones, with a CDN at the edge |
| Four to five times the load, for weeks | Two sized configurations, normal and peak, and a plan to move between them before the sale starts |
| Spikes arrive fast | Three cache layers in front of the application, so most requests never reach PHP |
| Estimate the monthly cost | Both configurations priced line by line |
| Include a plan for deployment | Infrastructure as code, and separate pipelines for infrastructure and application |
| Self-managed | Managed services for the stateful parts, so the operational burden stays reasonable |

The rest of this post is those decisions in detail.

## Choosing the Platform

For the storefront I chose Magento Open Source. It covers catalogue, search, checkout and order management in one product, it has a large community and extension ecosystem, and it leaves a path to the commercial edition if the business outgrows it.

It also has a useful property for an architect: it is demanding. A Magento store wants a full-page cache, an object cache, a search engine and a relational database before it performs well. That makes the supporting architecture matter, and it maps cleanly onto managed AWS services.

| Need | Component |
|---|---|
| Application runtime | Magento in containers on Amazon ECS, on EC2 capacity, with Nginx |
| Full-page HTTP cache | Varnish |
| Sessions and object cache | Amazon ElastiCache for Redis |
| Catalogue search | Amazon OpenSearch Service |
| Database | Amazon Aurora MySQL |
| Media and artefacts | Amazon S3 |

## The Architecture

![AWS architecture diagram: Route 53, CloudFront and WAF at the edge, load balancers, Varnish and Magento tiers across two availability zones, with OpenSearch, Redis and Aurora in private subnets, plus the deployment pipelines](/blog/images/ecommerce-aws-architecture.png)

A request takes this path:

1. **Route 53** resolves the domain.
2. **CloudFront** serves static assets from S3 and passes dynamic requests on. **AWS WAF** sits in front of it with managed rules for common exploits and rate-based rules against floods.
3. An **Application Load Balancer** spreads requests across the **Varnish** tier.
4. Varnish answers from its cache where it can. Misses go through a second load balancer to the **Magento** tier.
5. Magento reads sessions and cached objects from **Redis**, searches the catalogue in **OpenSearch**, and reads and writes orders in **Aurora**.

The idea behind the whole request path is simple: **the cheapest request is the one PHP never sees.** CloudFront takes the images, CSS and JavaScript. Varnish takes whole pages. Redis takes repeated database queries. By the time a request reaches the application, three layers have already tried to answer it.

### Two availability zones, three kinds of subnet

Everything runs across two availability zones. Each zone has a public subnet, a private application subnet and a separate private data subnet.

- **Public subnets** hold only the NAT gateways. Nothing customer-facing lives there.
- **Private application subnets** hold the Varnish and Magento instances. They reach the internet outbound through NAT, for patches and packages, and accept traffic only from the load balancers.
- **Private data subnets** hold Aurora, away from the application tier, so a security group mistake on the application side does not expose the database.

No instance has a public address. There is also no bastion host: administrators get a shell through AWS Systems Manager Session Manager, which means no SSH keys to manage and no inbound port to defend.

### Why Varnish gets its own tier

Varnish and Magento sit in separate Auto Scaling groups behind separate load balancers. It would be simpler to put them on the same instances, but they are different workloads. A cache node mostly hands back pages it already holds, while an application node runs PHP for every request it gets. Separating them means each tier is sized and scaled for its own load, and a slow deploy on the application tier never takes the cache down with it.

## Scaling for Sale Season

This is the part the design is really about. I sized two configurations: one for an ordinary week and one for a sale.

| Component | Normal | Peak |
|---|---|---|
| Varnish | t3.medium, 2 per zone (4) | c5.large, 4 per zone (8) |
| Magento on ECS | m5.large, 2 per zone (4) | m5.2xlarge, 4 per zone (8) |
| Aurora MySQL | db.r5.large, 1 writer and 2 readers | db.r5.2xlarge, 1 writer and 3 readers |
| ElastiCache Redis | cache.t3.medium, primary and replica | cache.r5.large, primary and replica |
| OpenSearch | r5.large, 2 data and 1 master | r5.xlarge, 3 data and 2 masters |

The stateless tiers scale out and up. The stateful ones mostly scale up, with extra read replicas for Aurora, because adding nodes to a database or a search cluster mid-sale is the kind of change you want to have finished before the sale starts.

Auto Scaling alone is not a sale plan. Reactive scaling responds to load that has already arrived, and a new instance takes minutes to become useful. So the plan has steps that happen before the first customer shows up:

- **Raise service limits early.** Account quotas are the classic way a scale-up fails at the worst moment. Ask for the increases weeks ahead.
- **Pre-warm.** Launch the extra capacity before the sale opens and let caches fill.
- **Scheduled scaling.** Sales have a start time. Use it, instead of waiting for CPU alarms.
- **Controlled limits.** Minimum and maximum sizes on every Auto Scaling group, so scaling stays inside a range someone has agreed to pay for.
- **Health checks everywhere.** Unhealthy instances are replaced automatically, and load balancers only route to healthy ones.

Because the whole environment is defined in Terraform, moving between the two configurations is a reviewed change to a variables file, not a night of clicking through consoles.

## Two Pipelines, on Purpose

Infrastructure and application code change at different speeds and carry different risks, so they get separate pipelines.

| Pipeline | Tooling | What it changes |
|---|---|---|
| Infrastructure | Bitbucket Pipelines running Terraform | Networks, clusters, databases, scaling configuration |
| Application | AWS CodePipeline: CodeCommit, CodeBuild, ECR, CodeDeploy | New container images rolled out to the ECS cluster |

An application release never touches the network, and an infrastructure change never ships application code by accident. Each pipeline has one job and its failures are easy to reason about.

One Terraform codebase drives three environments: production, pre-production and a lower environment for development. The differences live in variable files, and the shared pieces live in modules.

```text
/my-store-root
├── main.tf
├── variables.tf
├── outputs.tf
├── terraform.tfvars            # Defaults
├── terraform.tfvars.prod       # Production values
├── terraform.tfvars.preprod    # Pre-production values
├── terraform.tfvars.lowerenv   # Lower environment values
└── modules
    ├── vpc
    │   ├── main.tf
    │   ├── variables.tf
    │   └── outputs.tf
    ├── ecs
    └── rds
```

Pre-production exists so that the peak configuration can be rehearsed. If the first time you run the sale-sized environment is the sale, you are testing in production.

## Security as Layers

No single control is trusted to hold by itself.

- **Network:** private subnets for everything that computes or stores, tightly scoped security groups, and WAF at the edge.
- **Encryption at rest:** KMS for EBS volumes, Aurora storage and backups, OpenSearch and S3.
- **Encryption in transit:** TLS at the load balancer, TLS to the database and to Redis, HTTPS to S3. Certificates are issued and renewed by AWS Certificate Manager.
- **Secrets:** database credentials and keys live in Secrets Manager with automatic rotation. The application asks for them at runtime, so nothing is hardcoded or sitting in plain text.
- **Access:** least-privilege IAM roles, and multi-factor authentication for privileged accounts.
- **Detection:** CloudTrail, CloudWatch and GuardDuty for audit, metrics and threat detection.

## Knowing When Something Is Wrong

Each tier has a small number of signals that tell you whether it is healthy. I listed them up front so the dashboards and alarms could be built with the infrastructure, not after the first incident.

| Tier | What to watch |
|---|---|
| CloudFront | Cache hit ratio, latency, 4xx and 5xx rates |
| WAF | Allowed and blocked requests, rule matches, addresses with high request rates |
| Load balancers | Request count, latency, healthy and unhealthy host counts |
| Varnish | Hit and miss ratio, backend response time |
| ECS | CPU and memory utilisation, task count and health |
| Redis | Memory usage, evictions, hits and misses |
| OpenSearch | Search and indexing latency, node health, disk space |
| Aurora | CPU, connections, replica lag |
| Pipelines | Execution status, failure rate, stage duration |

CloudWatch alarms on these feed notifications through SNS, with one central dashboard. The cache hit ratios are the ones I would watch most closely during a sale. When they drop, every layer behind them is about to have a bad day.

## What It Costs

A design is not finished until someone knows what it costs. I priced both configurations in the AWS Pricing Calculator, on-demand, in the Melbourne region.

| Service | Normal (USD per month) | Peak (USD per month) |
|---|---|---|
| Aurora MySQL | $901 | $4,622 |
| Magento instances | $389 | $2,957 |
| OpenSearch | $488 | $1,624 |
| Varnish instances | $193 | $802 |
| ElastiCache Redis | $146 | $378 |
| Bitbucket, 10 users | $60 | $60 |
| Data transfer out | $57 | $57 |
| CloudFront | $40 | $40 |
| WAF, ECR and S3 | $18 | $18 |
| **Total** | **about $2,300** | **about $10,600** |

Two things stand out.

**The peak costs about four and a half times the baseline, which is roughly the size of the traffic spike it is built for.** That is what elasticity is for. You pay the peak price for the weeks of the sale, not for the year.

**The database is the largest line at both sizes.** At peak it is over 40 per cent of the bill. That tells you where optimisation effort pays: every query the caches absorb is capacity you do not have to buy at the most expensive tier.

These are the list prices of the time, with no savings plans or reserved capacity, so they are a ceiling. Committing to the baseline and paying on-demand only for the sale weeks would bring the normal figure down considerably.

## What I Would Change Today

Reviewing your own old design is a good discipline. A few things I would do differently:

- **Start from current versions.** I pinned the software to a known-good container image. For a new build today I would begin on currently supported releases of PHP, MySQL and the platform, and plan upgrades as routine work.
- **Reconsider the compute model.** ECS on EC2 gave control over instance types. Fargate would remove a layer of capacity management, at a price worth comparing.
- **Price the whole thing.** My estimate covered the big items but left out smaller ones such as the load balancers and NAT gateways. They do not change the conclusion, but an estimate should say what it excludes.
- **Decouple email.** I noted this at the time as a next step: put a queue between the application and Amazon SES so a burst of order confirmations cannot slow down checkout.
- **Write the disaster recovery plan.** Multi-zone gives availability, not recovery. A real plan needs agreed recovery time and recovery point objectives, and a tested restore.

None of these overturn the design. They are the difference between a diagram and a system that has been run for a year.

## What the Exercise Shows

The interesting work in architecture is rarely the diagram. It is the questions before it and the numbers after it: what are we assuming, what happens on the worst day, what does this cost, and how do we change it safely.

Tools have changed a great deal since I drew this, and a plausible diagram is now cheap. Deciding which trade-offs a business can live with, and standing behind the answer when the sale starts, is not. That part is still the job.
